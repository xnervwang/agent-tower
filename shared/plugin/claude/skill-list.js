// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/skill-list.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Keep <session id>.skills beside the conversation's work plan: the skills Agent Tower's search ranks with skillfind.
 * When agentTower.skillSearch is "auto", Agent Tower tells the model about the search only if this file says "fits": false,
 * meaning Claude Code left out or cut a skill's description.
 *
 * Agent Tower file format
 * ----------------------
 *
 * The file is JSON, with the fields Agent Tower reads for Claude Code, Codex and OpenCode alike:
 *
 *   format     1
 *   agent      "claude-code"
 *   writtenAt  when the file was written, in UTC
 *   fits       whether Claude Code listed every skill with its full description (see "What the model received")
 *   why        one line of English explaining fits
 *   skills     each skill's own name and the absolute path to its SKILL.md
 *
 * Entries for plugin skills also have invoke, the plugin:skill name the model calls them by.
 *
 * What the model received
 * -----------------------
 *
 * Claude Code records the listing it sends the model in transcript attachments of type skill_listing. An attachment with
 * isInitial true lists all skills available to the model, and one is written when a process starts its first turn and
 * after compaction. Later attachments list only added or changed skills. Disabled skills, skills only the user can invoke,
 * and skills turned off in skillOverrides are already left out.
 *
 * The rules for skillListingBudgetFraction and skillListingMaxDescChars are compiled into the Claude Code binary and have
 * changed between releases, so the hook reads what this conversation's model received from the transcript rather than
 * working it out.
 *
 * A listing line normally reads "- <name>: <description>". Claude Code can leave the description out to meet its budget,
 * and a line containing only "- <name>" then makes fits false. A skill the user set to "name-only" in skillOverrides is
 * listed that way on purpose and does not make fits false. A description that ends in "…" and is not in the skill's own
 * SKILL.md was cut by Claude Code, and also makes fits false.
 *
 * Where Claude Code loads skills
 * ------------------------------
 *
 * The hook looks for a skill outside plugins where Claude Code reads it, in the same order: managed skills in the
 * platform's managed folder, user skills in the skills folder under CLAUDE_CONFIG_DIR (by default ~/.claude), then project
 * skills. For project skills, Claude Code reads .claude/skills from the working folder up to and including its git root,
 * nearest first, stopping before the home folder.
 *
 * The model calls a plugin skill plugin:skill, and each folder between the plugin's skills folder and the skill adds a
 * part, as in plugin:folder:skill. The plugin manifest names the skills folder; the default is skills/.
 *
 * Claude Code loads a directory marketplace plugin in place. Its root is the marketplace's installLocation joined with the
 * plugin's source in marketplace.json. The installPath in installed_plugins.json can point to a stale copy that still
 * exists on disk, so finding a SKILL.md there does not show which copy Claude Code loaded. For other marketplaces,
 * installPath in installed_plugins.json is the loaded root. CLAUDE_PLUGIN_ROOT is the root of this hook's own plugin.
 *
 * Skills without a matching SKILL.md have no entry in the file. Claude Code's bundled skills have no SKILL.md, and
 * legacy commands use .claude/commands/*.md.
 *
 * Transcript and write limits
 * ---------------------------
 *
 * The hook runs on every message and at the end of every turn. A transcript can reach a gigabyte. The .skills-seen file
 * beside the work plan records the transcript's path, the byte offset read, and the listing so far. Each run reads only
 * new bytes, up to SCAN_MAX.
 *
 * On the first read, or if more than SCAN_MAX bytes have arrived, the hook searches the last SCAN_MAX bytes for the newest
 * complete listing. Changed skills alone cannot establish the full list. If that window holds no complete listing, the
 * hook applies the changes it finds to the listing it already had. On a first read it has none, and writes no skills file
 * until the next complete listing after compaction or resume.
 *
 * The hook replaces the skills file by renaming a temporary file only when content other than writtenAt changes. It prints
 * nothing for the model, and while the work plan is off it stops before reading the transcript. Failures are ignored so a
 * hook that runs on every message cannot interrupt the conversation.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const { PyFloat, json_dumps, run_cli, is_int: isInt, numeric } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['SKILLS_SEEN_SUFFIX', 'SKILLS_SUFFIX', 'open_tail', 'plan_file', 'read_payload', 'settings', 'side_file',
  'write_quietly'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than surfacing as
   a TypeError that main()'s fail-open would swallow. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const { SKILLS_SEEN_SUFFIX, SKILLS_SUFFIX, open_tail, plan_file, read_payload, settings, side_file, write_quietly } = planPath;

const FORMAT = 1;
const AGENT = 'claude-code';
const SCAN_MAX = 6 << 20;
const MARK = Buffer.from('"skill_listing"', 'latin1');
const ELLIPSIS = '\u2026';
const NAME_ONLY = 'name-only';
// Where Claude Code reads managed skills, by platform.
const MANAGED = {
  darwin: '/Library/Application Support/ClaudeCode',
  win32: 'C:\\Program Files\\ClaudeCode',
};
const MANAGED_DEFAULT = '/etc/claude-code';

/* --- The few Python semantics the code below relies on ------------------------------------------------------------ */

class AttributeError extends Error {
  constructor(message) { super(message); this.name = 'AttributeError'; }
}

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* Python's name for the type of `v`, as its messages give it. Unlike pycompat's type_name, a Buffer is
   bytes. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (v instanceof PyFloat) return 'float';
  if (Array.isArray(v)) return 'list';
  if (Buffer.isBuffer(v)) return 'bytes';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

/* Any object but a list, bytes or a PyFloat is a dict here (a Set, a Map, an Error too), where pycompat's is_dict
   takes only a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !Buffer.isBuffer(v) && !(v instanceof PyFloat);
const own = (d, k) => Object.prototype.hasOwnProperty.call(d, k);

/* Whether Python takes `v` as true: None, False, zero and every empty string, list or dict are false; NaN is true.
   Unlike pycompat's truthy, bytes count by their length, any other object but a PyFloat by its own keys (an empty
   Set or an Error is false), and a bigint is true. */
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v) || Buffer.isBuffer(v)) return v.length > 0;
  if (typeof v === 'object') return keysOf(v).length > 0;
  return true;
}

/* The order Python keeps a dict's keys in, for the dicts made here and those loads() reads: a JavaScript object puts the
   keys that look like integers first, whatever order they were added in. A dict from elsewhere has its object's order. */
const ORDER = new WeakMap();
function newDict() {
  const d = Object.create(null);
  ORDER.set(d, []);
  return d;
}
const keysOf = (d) => ORDER.get(d) || Object.keys(d);
/* d[key] = value, the key keeping its place when it is there already. */
function dset(d, key, value) {
  const order = ORDER.get(d);
  if (order && !own(d, key)) order.push(key);
  Object.defineProperty(d, key, { value, writable: true, enumerable: true, configurable: true });
}
/* dict.get(key, default) on a dict. */
const dget = (d, key, fallback = null) => (own(d, key) ? d[key] : fallback);
/* value.get(key), with the AttributeError Python raised for a value that is not a dict. */
function pyGet(value, key) {
  if (!isDict(value)) throw new AttributeError(`'${typeName(value)}' object has no attribute 'get'`);
  return dget(value, key);
}
/* dict(d): a copy in the same order. */
function copyDict(d) {
  const out = newDict();
  for (const k of keysOf(d)) dset(out, k, d[k]);
  return out;
}

/* Python's a == b for values read from JSON or made here: True == 1 == 1.0, dicts equal whatever their order. Not
   shared through pycompat: each module's pyEq compares a bool, a BigInt, a Set, a Map or a dict its own way. */
function pyEq(a, b) {
  const x = numeric(a);
  const y = numeric(b);
  if (x !== null || y !== null) return x !== null && y !== null && x === y;
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a === null || a === undefined) && (b === null || b === undefined);
  }
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => pyEq(v, b[i]));
  }
  if (isDict(a) && isDict(b)) {
    const ka = keysOf(a);
    return ka.length === keysOf(b).length && ka.every((k) => own(b, k) && pyEq(a[k], b[k]));
  }
  return a === b;
}

/* `impl` taking its parameters `names` in order or by name, the ones given by name in an options object last
   (pycompat.js): a plain object with at least one key, every key one of `names`. A parameter left out takes `impl`'s
   default; one of the first `required` left out raises the TypeError Python raised. Only for a function whose last
   parameter is never a dict, which could not be told from the options. Unlike pycompat's kw(), its TypeErrors name
   neither the parameters missing nor a range of counts. */
function kw(names, required, impl) {
  const fn = (...given) => {
    let args = given;
    let opts = {};
    const last = given[given.length - 1];
    if (last !== null && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype) {
      const keys = Object.keys(last);
      if (keys.length && keys.every((k) => names.includes(k))) {
        args = given.slice(0, -1);
        opts = last;
      }
    }
    if (args.length > names.length) {
      throw new TypeError(`${impl.name}() takes ${names.length} positional arguments but ${args.length} were given`);
    }
    const out = [];
    const missing = [];
    names.forEach((n, i) => {
      if (i < args.length) {
        if (own(opts, n)) throw new TypeError(`${impl.name}() got multiple values for argument '${n}'`);
        out.push(args[i]);
      } else if (own(opts, n)) out.push(opts[n]);
      else {
        if (i < required) missing.push(n);
        out.push(undefined);
      }
    });
    if (missing.length) {
      throw new TypeError(`${impl.name}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}`);
    }
    return impl(...out);
  };
  Object.defineProperty(fn, 'name', { value: impl.name });
  return fn;
}

/* str.partition(sep). */
function partition(s, sep) {
  const i = s.indexOf(sep);
  return i < 0 ? [s, '', ''] : [s.slice(0, i), sep, s.slice(i + sep.length)];
}

/* `for x in value` over a JSON value: a dict's keys, a string's characters, a list's items; TypeError for a number. */
function pyIter(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return [...value];
  if (isDict(value)) return keysOf(value);
  throw new TypeError(`'${typeName(value)}' object is not iterable`);
}

/* Python's order of two strings, code point by code point. */
function cpCompare(a, b) {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < x.length && i < y.length; i += 1) {
    const p = x[i].codePointAt(0);
    const q = y[i].codePointAt(0);
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length - y.length;
}

/* --- json.loads ---------------------------------------------------------------------------------------------------- */

const JSON_SPACE = /[ \t\n\r]*/y;
const JSON_NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_PLAIN = /[^"\\\x00-\x1f]*/y;
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const JSON_WORDS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => new PyFloat(NaN)],
  ['Infinity', () => new PyFloat(Infinity)], ['-Infinity', () => new PyFloat(-Infinity)]];

/* json.loads(text) as Python's decoder reads it: NaN, Infinity and -Infinity are numbers, a number written with a fraction
   or an exponent is a float (a PyFloat), a whole one an int, and an object a dict in the order its keys first appear,
   the last value of a repeated key kept. Throws a ValueError for anything Python refuses, a byte order mark included.
   Not pycompat's json_loads (JSON.parse, which tells no float from an int): each module's loads() gives a large int, a
   dict and a refusal its own way. */
function loads(s) {
  const refuse = (what) => {
    const e = new Error(what);
    e.name = 'JSONDecodeError';
    throw e;
  };
  if (s.startsWith('\ufeff')) refuse('Unexpected UTF-8 BOM (decode using utf-8-sig)');
  let i = 0;
  const skip = () => { JSON_SPACE.lastIndex = i; JSON_SPACE.exec(s); i = JSON_SPACE.lastIndex; };
  const string = () => {
    i += 1;
    let out = '';
    for (;;) {
      JSON_PLAIN.lastIndex = i;
      JSON_PLAIN.exec(s);
      out += s.slice(i, JSON_PLAIN.lastIndex);
      i = JSON_PLAIN.lastIndex;
      const ch = s[i];
      if (ch === '"') { i += 1; return out; }
      if (ch !== '\\') refuse(ch === undefined ? 'Unterminated string' : 'Invalid control character');
      const e = s[i + 1];
      if (e === 'u') {
        const h = s.slice(i + 2, i + 6);
        if (!/^[0-9A-Fa-f]{4}$/.test(h)) refuse('Invalid \\uXXXX escape');
        out += String.fromCharCode(parseInt(h, 16));
        i += 6;
      } else if (e !== undefined && own(JSON_ESCAPES, e)) {
        out += JSON_ESCAPES[e];
        i += 2;
      } else refuse('Invalid \\escape');
    }
  };
  const value = () => {
    const ch = s[i];
    if (ch === '"') return string();
    if (ch === '{') {
      i += 1;
      skip();
      const o = newDict();
      if (s[i] === '}') { i += 1; return o; }
      for (;;) {
        if (s[i] !== '"') refuse('Expecting property name enclosed in double quotes');
        const k = string();
        skip();
        if (s[i] !== ':') refuse("Expecting ':' delimiter");
        i += 1;
        skip();
        dset(o, k, value());
        skip();
        if (s[i] === '}') { i += 1; return o; }
        if (s[i] !== ',') refuse("Expecting ',' delimiter");
        i += 1;
        skip();
      }
    }
    if (ch === '[') {
      i += 1;
      skip();
      const a = [];
      if (s[i] === ']') { i += 1; return a; }
      for (;;) {
        a.push(value());
        skip();
        if (s[i] === ']') { i += 1; return a; }
        if (s[i] !== ',') refuse("Expecting ',' delimiter");
        i += 1;
        skip();
      }
    }
    for (const [word, make] of JSON_WORDS) if (s.startsWith(word, i)) { i += word.length; return make(); }
    JSON_NUMBER.lastIndex = i;
    const m = JSON_NUMBER.exec(s);
    if (!m) refuse('Expecting value');
    i = JSON_NUMBER.lastIndex;
    if (m[1] === undefined && m[2] === undefined) {
      const n = Number(m[0]);
      return n === 0 ? 0 : n;
    }
    return new PyFloat(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data');
  return got;
}

/* open(path, encoding="utf-8").read(): strict UTF-8 with its byte order mark kept, \r\n and \r read as \n. */
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const readText = (p) => UTF8.decode(fs.readFileSync(p)).replace(/\r\n?/g, '\n');

/* --- os.path ------------------------------------------------------------------------------------------------------- */

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. */
function splitdrive(p) {
  const c = [...p];
  if (c.length >= 2) {
    const n = c.map((x) => (x === '/' ? '\\' : x));
    if (n[0] === '\\' && n[1] === '\\' && n[2] !== '\\') {
      const i = n.indexOf('\\', 2);
      if (i === -1) return ['', p];
      let j = n.indexOf('\\', i + 1);
      if (j === i + 1) return ['', p];
      if (j === -1) j = c.length;
      return [c.slice(0, j).join(''), c.slice(j).join('')];
    }
    if (n[1] === ':') return [c.slice(0, 2).join(''), c.slice(2).join('')];
  }
  return ['', p];
}

/* os.path.join(a, ...parts): a part that is absolute starts the path anew. */
function join(a, ...parts) {
  for (const b of [a, ...parts]) {
    if (typeof b !== 'string') throw new TypeError(`join() argument must be str or bytes, not '${typeName(b)}'`);
  }
  if (!WINDOWS) {
    let out = a;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  let [drive, rest] = splitdrive(a);
  for (const b of parts) {
    const [bDrive, bRest] = splitdrive(b);
    if (bRest && SEPS.includes(bRest[0])) {
      if (bDrive || !drive) drive = bDrive;
      rest = bRest;
      continue;
    }
    if (bDrive && bDrive !== drive) {
      if (bDrive.toLowerCase() !== drive.toLowerCase()) {
        drive = bDrive;
        rest = bRest;
        continue;
      }
      drive = bDrive;
    }
    if (rest && !SEPS.includes(rest[rest.length - 1])) rest += '\\';
    rest += bRest;
  }
  if (rest && !SEPS.includes(rest[0]) && drive && drive.slice(-1) !== ':') return `${drive}\\${rest}`;
  return drive + rest;
}

/* os.path.normpath(p): "." and ".." resolved and repeated separators made one; on POSIX two leading slashes are kept
   and three or more become one, on Windows the separators become backslashes. */
function normpath(p) {
  if (!WINDOWS) {
    if (!p) return '.';
    let lead = p.startsWith('/') ? 1 : 0;
    if (lead && p.startsWith('//') && !p.startsWith('///')) lead = 2;
    const comps = [];
    for (const c of p.split('/')) {
      if (c === '' || c === '.') continue;
      if (c !== '..' || (!lead && !comps.length) || (comps.length && comps[comps.length - 1] === '..')) comps.push(c);
      else if (comps.length) comps.pop();
    }
    return `${'/'.repeat(lead)}${comps.join('/')}` || '.';
  }
  if (p.startsWith('\\\\.\\') || p.startsWith('\\\\?\\')) return p;
  let [prefix, rest] = splitdrive(p.replace(/\//g, '\\'));
  if (rest.startsWith('\\')) {
    prefix += '\\';
    rest = rest.replace(/^\\+/, '');
  }
  const comps = rest.split('\\');
  let i = 0;
  while (i < comps.length) {
    if (!comps[i] || comps[i] === '.') comps.splice(i, 1);
    else if (comps[i] === '..') {
      if (i > 0 && comps[i - 1] !== '..') {
        comps.splice(i - 1, 2);
        i -= 1;
      } else if (i === 0 && prefix.endsWith('\\')) comps.splice(i, 1);
      else i += 1;
    } else i += 1;
  }
  if (!prefix && !comps.length) comps.push('.');
  return prefix + comps.join('\\');
}

/* os.path.isabs(s). */
function isabs(s) {
  if (typeof s !== 'string') throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(s)}`);
  if (!WINDOWS) return s.startsWith('/');
  if (s.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(s)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
}

/* os.path.abspath(p): `p` against the current folder, normalised. */
function abspath(p) {
  if (WINDOWS) return normpath(path.resolve(p));
  return normpath(isabs(p) ? p : join(process.cwd(), p));
}

/* os.path.split(p). */
function splitPath(p) {
  if (!WINDOWS) {
    const i = p.lastIndexOf('/') + 1;
    let head = p.slice(0, i);
    if (head && head !== '/'.repeat(head.length)) head = head.replace(/\/+$/, '');
    return [head, p.slice(i)];
  }
  const [d, rest] = splitdrive(p);
  let i = rest.length;
  while (i && !SEPS.includes(rest[i - 1])) i -= 1;
  const head = rest.slice(0, i);
  return [d + (head.replace(/[\\/]+$/, '') || head), rest.slice(i)];
}
const dirname = (p) => splitPath(p)[0];
const basename = (p) => splitPath(p)[1];

/* os.path.normcase(s): on Windows lower case with backslashes, elsewhere `s` itself. */
const normcase = (s) => (WINDOWS ? s.replace(/\//g, '\\').toLowerCase() : s);

/* os.path.expanduser("~"). On POSIX: HOME without its trailing slashes ("/" when nothing is left), else the home folder
   of the user's password entry. On Windows: USERPROFILE, else HOMEDRIVE joined with HOMEPATH, else "~". */
function userHome() {
  const env = process.env;
  if (WINDOWS) {
    if (env.USERPROFILE !== undefined) return env.USERPROFILE;
    if (env.HOMEPATH === undefined) return '~';
    return join(env.HOMEDRIVE !== undefined ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let home = env.HOME;
  if (home === undefined) {
    try { home = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return home.replace(/\/+$/, '') || '/';
}

function statOf(p) {
  try { return fs.statSync(p); } catch (_) { return null; }
}
const exists = (p) => statOf(p) !== null;
const isdir = (p) => { const st = statOf(p); return Boolean(st && st.isDirectory()); };
const isfile = (p) => { const st = statOf(p); return Boolean(st && st.isFile()); };

/* --- The hook ------------------------------------------------------------------------------------------------------ */

function config_dir() {
  return process.env.CLAUDE_CONFIG_DIR || join(userHome(), '.claude');
}

/* The JSON in the file at `p` as loads() reads it, or null where Python's json.load raised. Kept here: the other
   modules' load_json take the text, or raise. */
const load_json = kw(['path'], 1, function load_json(p) {
  try {
    return loads(readText(p));
  } catch (_) {
    return null;
  }
});

function as_dict(value) {
  return isDict(value) ? value : newDict();
}

// ---- the listing in the transcript ----

/* [[name, description or null]] in the order of the listing, or null when it cannot be read. */
function entries_of(attachment) {
  const content = pyGet(attachment, 'content');
  const names = pyGet(attachment, 'names');
  if (typeof content !== 'string') return null;
  const known = Array.isArray(names) ? new Set(names.filter((n) => typeof n === 'string')) : null;
  const out = [];
  for (const line of content.split('\n')) {
    let head = null;
    if (line.startsWith('- ')) {
      const body = line.slice(2);
      let [name, sep, rest] = partition(body, ': ');
      if (!sep) [name, rest] = [body, null];
      if (known === null || known.has(name)) head = [name, rest];
    }
    if (head) out.push([head[0], head[1]]);
    else if (out.length && out[out.length - 1][1] !== null) out[out.length - 1][1] += `\n${line}`;
  }
  return out.map(([n, d]) => [n, d]);
}

/* The attachment of a skill_listing record of the main thread, or null. `line` is the record's bytes. */
const listing_record = kw(['line'], 1, function listing_record(line) {
  if (Buffer.isBuffer(line)) {
    if (!line.includes(MARK)) return null;
  } else if (typeof line === 'string') {
    throw new TypeError("'in <string>' requires string as left operand, not bytes");
  } else if (Array.isArray(line) || isDict(line)) {
    return null;
  } else {
    throw new TypeError(`argument of type '${typeName(line)}' is not iterable`);
  }
  let rec;
  try {
    rec = loads(line.toString('utf8'));
  } catch (_) {
    return null;
  }
  if (!isDict(rec) || dget(rec, 'type') !== 'attachment' || truthy(dget(rec, 'isSidechain'))) return null;
  const att = dget(rec, 'attachment');
  if (!isDict(att) || dget(att, 'type') !== 'skill_listing') return null;
  return att;
});

/* `listing` ({name: description}, in order) with one more listing record applied. */
function apply(listing, att) {
  const entries = entries_of(att);
  if (entries === null) return listing;
  let out;
  if (truthy(pyGet(att, 'isInitial'))) out = newDict();
  else if (listing === null || listing === undefined) {
    // Only the skills that changed, with no full listing to add them to.
    return null;
  } else out = copyDict(listing);
  for (const [name, desc] of entries) dset(out, name, desc);
  return out;
}

/* The whole lines in `data` and how many bytes they take; a last line still being written is left for later. */
const complete_lines = kw(['data'], 1, function complete_lines(data) {
  const end = data.lastIndexOf(0x0a);
  if (end < 0) return [[], 0];
  const lines = [];
  let at = 0;
  for (;;) {
    const nl = data.indexOf(0x0a, at);
    if (nl < 0 || nl >= end) {
      lines.push(data.subarray(at, end));
      break;
    }
    lines.push(data.subarray(at, nl));
    at = nl + 1;
  }
  return [lines, end + 1];
});

/* The newest listing and the state to keep: [listing or null, new state]. */
function scan(transcript, seen) {
  const tail = open_tail(transcript);
  if (tail === null || tail === undefined) return [null, seen];
  const size = tail.size;
  const same = isDict(seen) && pyEq(dget(seen, 'transcript'), transcript);
  let listing = null;
  if (same && Array.isArray(dget(seen, 'listing'))) {
    listing = newDict();
    for (const pair of dget(seen, 'listing')) {
      if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string') {
        dset(listing, pair[0], typeof pair[1] === 'string' ? pair[1] : null);
      }
    }
  }
  const given = same ? dget(seen, 'offset') : null;
  let offset;
  if (isInt(given) && numeric(given) >= 0 && numeric(given) <= size && size - numeric(given) <= SCAN_MAX) {
    offset = numeric(given);
    const data = tail.bytes_after(offset);
    const [lines, used] = complete_lines(data);
    for (const line of lines) {
      const att = listing_record(line);
      if (att !== null) listing = apply(listing, att);
    }
    offset += used;
  } else {
    const start = Math.max(0, size - SCAN_MAX);
    let data = tail.bytes_after(Math.max(0, start - 1));
    const whole = start === 0 || (data.length > 0 && data[0] === 0x0a);
    if (start > 0) data = data.subarray(1);
    let [lines, used] = complete_lines(data);
    if (!whole && lines.length) lines = lines.slice(1);
    let found = lines.map((line) => listing_record(line)).filter((att) => att !== null);
    let first = null;
    found.forEach((att, i) => { if (truthy(dget(att, 'isInitial'))) first = i; });
    if (first !== null) {
      listing = null;
      found = found.slice(first);
    }
    for (const att of found) listing = apply(listing, att);
    offset = start + used;
  }
  const state = { transcript, offset, listing: listing !== null ? keysOf(listing).map((n) => [n, listing[n]]) : null };
  return [listing, state];
}

// ---- where each skill is ----

const settings_files = kw(['cwd'], 1, function settings_files(cwd) {
  const files = [join(config_dir(), 'settings.json')];
  if (truthy(cwd)) files.push(join(cwd, '.claude', 'settings.json'), join(cwd, '.claude', 'settings.local.json'));
  return files;
});

/* The setting `key` from the user, project and local settings, later ones on top, for an object setting. */
const merged_setting = kw(['cwd', 'key'], 2, function merged_setting(cwd, key) {
  const out = newDict();
  for (const f of settings_files(cwd)) {
    const given = as_dict(dget(as_dict(load_json(f)), key));
    for (const k of keysOf(given)) dset(out, k, given[k]);
  }
  return out;
});

/* The .claude/skills folders from `cwd` up to its git root, short of the home folder, nearest first. */
const project_skill_dirs = kw(['cwd'], 1, function project_skill_dirs(cwd) {
  if (!truthy(cwd) || !isabs(cwd)) return [];
  const home = normcase(abspath(userHome()));
  let d = abspath(cwd);
  let root = null;
  let probe = d;
  for (;;) {
    if (exists(join(probe, '.git'))) {
      root = probe;
      break;
    }
    const up = dirname(probe);
    if (up === probe) break;
    probe = up;
  }
  const out = [];
  for (;;) {
    if (normcase(d) === home) break;
    out.push(join(d, '.claude', 'skills'));
    if (root !== null && d === root) break;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return out;
});

/* {plugin name: [root, ...]}, the enabled ones first. A plugin from a directory marketplace is loaded where it lies in
   that marketplace; any other from the copy Claude Code installed. */
const plugin_roots = kw(['cwd'], 1, function plugin_roots(cwd) {
  const plugins = config_dir();
  const installed = as_dict(dget(as_dict(load_json(join(plugins, 'plugins', 'installed_plugins.json'))), 'plugins'));
  const markets = as_dict(load_json(join(plugins, 'plugins', 'known_marketplaces.json')));
  const enabled = merged_setting(cwd, 'enabledPlugins');
  const found = new Map();
  for (const key of keysOf(installed)) {
    const entries = installed[key];
    const [name, , market] = partition(String(key), '@');
    let root = null;
    const m = as_dict(dget(markets, market));
    const place = dget(m, 'installLocation');
    if (dget(as_dict(dget(m, 'source')), 'source') === 'directory' && typeof place === 'string') {
      const manifest = as_dict(load_json(join(place, '.claude-plugin', 'marketplace.json')));
      const listed = dget(manifest, 'plugins');
      for (const p of pyIter(truthy(listed) ? listed : [])) {
        if (isDict(p) && dget(p, 'name') === name && typeof dget(p, 'source') === 'string') root = normpath(join(place, p.source));
      }
    }
    if (root === null) {
      for (const e of Array.isArray(entries) ? entries : [entries]) {
        if (isDict(e) && typeof dget(e, 'installPath') === 'string') {
          root = e.installPath;
          break;
        }
      }
    }
    if (truthy(root)) {
      if (!found.has(name)) found.set(name, []);
      found.get(name).push([dget(enabled, key) !== true, root]);
    }
  }
  const out = newDict();
  for (const [name, roots] of found) {
    // Array.prototype.sort is stable, as Python's sorted() is: the enabled roots first, each group in its order.
    dset(out, name, roots.slice().sort((a, b) => Number(a[0]) - Number(b[0])).map(([, r]) => r));
  }
  const ownRoot = process.env.CLAUDE_PLUGIN_ROOT;
  if (ownRoot && isdir(ownRoot)) {
    const given = dget(as_dict(load_json(join(ownRoot, '.claude-plugin', 'plugin.json'))), 'name');
    const name = truthy(given) ? given : basename(ownRoot);
    if (typeof name === 'string') dset(out, name, [ownRoot, ...dget(out, name, []).filter((r) => r !== ownRoot)]);
    // A list or dict cannot be a dict key in Python. Any other name that is not a string is a key no skill's plugin
    // name, which is a string, ever looks up, so it is left out.
    else if (Array.isArray(name) || isDict(name)) throw new TypeError(`unhashable type: '${typeName(name)}'`);
  }
  return out;
});

const plugin_skill_dirs = kw(['root'], 1, function plugin_skill_dirs(root) {
  let given = dget(as_dict(load_json(join(root, '.claude-plugin', 'plugin.json'))), 'skills');
  if (typeof given === 'string') given = [given];
  if (Array.isArray(given) && given.length) return given.filter((g) => typeof g === 'string').map((g) => normpath(join(root, g)));
  return [join(root, 'skills')];
});

/* [SKILL.md path, the skill's own name, the name the model invokes it by] or null when no SKILL.md is found. */
function locate(name, cwd, roots) {
  if (name.includes(':')) {
    const [plugin, , rest] = partition(name, ':');
    const parts = rest.split(':');
    for (const root of dget(roots, plugin, [])) {
      for (const d of plugin_skill_dirs(root)) {
        const p = join(d, ...parts, 'SKILL.md');
        if (isfile(p)) return [p, parts[parts.length - 1], name];
        if (parts.length === 1 && basename(d) === parts[0] && isfile(join(d, 'SKILL.md'))) return [join(d, 'SKILL.md'), parts[0], name];
      }
    }
    return null;
  }
  const managed = join(own(MANAGED, process.platform) ? MANAGED[process.platform] : MANAGED_DEFAULT, '.claude', 'skills');
  for (const d of [managed, join(config_dir(), 'skills'), ...project_skill_dirs(cwd)]) {
    const p = join(d, name, 'SKILL.md');
    if (isfile(p)) return [p, name, name];
  }
  return null;
}

const text_of = kw(['path'], 1, function text_of(p) {
  try {
    return readText(p);
  } catch (_) {
    return '';
  }
});

// ---- the file ----

/* The .skills content for `listing`, without its time. */
const build = kw(['listing', 'cwd'], 2, function build(listing, cwd) {
  const roots = plugin_roots(cwd);
  const overrides = merged_setting(cwd, 'skillOverrides');
  const skills = [];
  let without = 0;
  let cut = 0;
  const names = keysOf(listing);
  for (const name of names) {
    const desc = listing[name];
    const where = locate(name, cwd, roots);
    if (where) {
      const [p, ownName, invoke] = where;
      const item = { name: ownName, path: abspath(p) };
      if (invoke !== ownName) item.invoke = invoke;
      skills.push(item);
    }
    if (desc === null || desc === undefined) {
      if (dget(overrides, name) !== NAME_ONLY) without += 1;
    } else if (desc.endsWith(ELLIPSIS) && !(where && text_of(where[0]).includes(desc))) cut += 1;
  }
  const total = names.length;
  let why;
  if (!without && !cut) why = `Claude Code listed all ${total} skills with their full descriptions`;
  else {
    const said = [];
    if (without) said.push(`${without} of ${total} skills with only their name`);
    if (cut) said.push(`${cut} ${cut === 1 ? 'description' : 'descriptions'} shortened`);
    why = `Claude Code listed ${said.join(' and ')}`;
  }
  skills.sort((a, b) => cpCompare(a.invoke || a.name, b.invoke || b.name));
  return { format: FORMAT, agent: AGENT, fits: !without && !cut, why, skills };
});

/* The time now in UTC, to the second, as 2026-01-02T03:04:05Z. */
function now_iso() {
  return new Date().toISOString().replace(/\.\d+Z$/, 'Z');
}

const respond = kw(['payload', 'directory'], 1, function respond(payload, directory = null) {
  const plan = plan_file(payload, directory);
  const transcript = pyGet(payload, 'transcript_path');
  if (!truthy(plan) || typeof transcript !== 'string' || !isfile(transcript)) return null;
  if (!truthy(dget(settings(dirname(plan)), 'enabled', true))) return null;
  const seenPath = side_file(plan, SKILLS_SEEN_SUFFIX);
  const seen = load_json(seenPath);
  const [listing, state] = scan(transcript, isDict(seen) ? seen : newDict());
  if (!pyEq(state, seen)) write_quietly(seenPath, json_dumps(state, { ensure_ascii: false }));
  if (listing === null) return null;
  const cwd = typeof pyGet(payload, 'cwd') === 'string' ? pyGet(payload, 'cwd') : '';
  const body = build(listing, cwd);
  const out = side_file(plan, SKILLS_SUFFIX);
  const old = as_dict(load_json(out));
  const kept = newDict();
  for (const k of keysOf(old)) if (k !== 'writtenAt') dset(kept, k, old[k]);
  if (pyEq(kept, body)) return null;
  const text = { format: body.format, agent: body.agent, writtenAt: now_iso(), fits: body.fits, why: body.why, skills: body.skills };
  write_quietly(out, `${json_dumps(text, { ensure_ascii: false, indent: 1 })}\n`);
  return null;
});

const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* The hook, or the self-test when the first argument is --selftest. */
function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  if (argv && argv[0] === '--selftest') return selftest(io);
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (isDict(payload)) {
    try {
      respond(payload);
    } catch (_) { /* a hook that runs on every message never stops the conversation */ }
  }
  return 0;
}

function selftest(io = DEFAULT_IO) {
  const { EXAMPLE_SESSION_ID } = planPath;
  if (EXAMPLE_SESSION_ID === undefined) {
    const e = new Error("cannot import name 'EXAMPLE_SESSION_ID' from 'plan_path'");
    e.name = 'ImportError';
    throw e;
  }

  const failures = [];

  const check = (label, cond) => {
    io.out(`${cond ? 'PASS ' : 'FAIL '}${label}\n`);
    if (!cond) failures.push(label);
  };

  const put = (p, text) => {
    fs.mkdirSync(dirname(p), { recursive: true });
    fs.writeFileSync(p, text, 'utf8');
  };

  const skill = (folder, desc) => {
    put(join(folder, 'SKILL.md'), `---\nname: ${basename(folder)}\ndescription: ${desc}\n---\n\nBody.\n`);
  };

  const listing = (entries, initial = true) => {
    const lines = entries.map(([n, d]) => (d !== null ? `- ${n}: ${d}` : `- ${n}`));
    return `${json_dumps({ type: 'attachment', isSidechain: false, attachment: {
      type: 'skill_listing', content: lines.join('\n'), skillCount: entries.length, isInitial: initial,
      names: entries.map(([n]) => n) } })}\n`;
  };

  const keys = ['HOME', 'USERPROFILE', 'CLAUDE_CONFIG_DIR', 'CLAUDE_PLUGIN_ROOT'];
  const saved = {};
  for (const k of keys) saved[k] = process.env[k];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp'));
  try {
    const home = join(tmp, 'home');
    const cfg = join(home, '.claude');
    const data = join(tmp, 'data');
    fs.mkdirSync(data);
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    process.env.CLAUDE_CONFIG_DIR = cfg;
    delete process.env.CLAUDE_PLUGIN_ROOT;

    skill(join(cfg, 'skills', 'blind-review'), 'Read a text the way a stranger would');
    skill(join(cfg, 'skills', 'on-purpose'), 'Ends on purpose…');
    const proj = join(home, 'work', 'app');
    fs.mkdirSync(join(proj, '.git'), { recursive: true });
    const cwd = join(proj, 'src');
    fs.mkdirSync(cwd);
    skill(join(proj, '.claude', 'skills', 'build-it'), 'Builds the app and runs its tests');
    skill(join(home, 'work', '.claude', 'skills', 'outside'), 'Above the git root');
    const place = join(tmp, 'market');
    put(join(place, '.claude-plugin', 'marketplace.json'), json_dumps({ plugins: [{ name: 'tools', source: './tools' }] }));
    skill(join(place, 'tools', 'skills', 'deploy'), 'Deploy the service');
    skill(join(place, 'tools', 'skills', 'db', 'migrate'), 'Run the migrations');
    const cache = join(tmp, 'cache');
    skill(join(cache, 'tools', '1.0', 'skills', 'deploy'), 'An older copy');
    put(join(cache, 'docs', '2.0', '.claude-plugin', 'plugin.json'), json_dumps({ name: 'docs', skills: ['./extra'] }));
    skill(join(cache, 'docs', '2.0', 'extra', 'write'), 'Write the docs');
    put(join(cfg, 'plugins', 'installed_plugins.json'), json_dumps({ version: 2, plugins: {
      'tools@local': [{ scope: 'user', installPath: join(cache, 'tools', '1.0') }],
      'docs@gh': [{ scope: 'user', installPath: join(cache, 'docs', '2.0') }] } }));
    put(join(cfg, 'plugins', 'known_marketplaces.json'), json_dumps({
      local: { source: { source: 'directory', path: place }, installLocation: place },
      gh: { source: { source: 'github', repo: 'someone/docs' }, installLocation: join(tmp, 'gh') } }));
    put(join(cfg, 'settings.json'), json_dumps({ enabledPlugins: { 'tools@local': true, 'docs@gh': true } }));

    const sid = EXAMPLE_SESSION_ID;
    const transcript = join(tmp, 't.jsonl');
    put(transcript, `${json_dumps({ type: 'user', message: { content: 'hello' } })}\n`);
    const out = join(data, sid + SKILLS_SUFFIX);

    const run = (session = sid, folder = cwd, p = transcript) => {
      respond({ session_id: session, transcript_path: p, cwd: folder, hook_event_name: 'Stop' }, data);
    };
    const written = (session = sid) => load_json(join(data, session + SKILLS_SUFFIX));
    const append = (text, p = transcript) => { fs.appendFileSync(p, text, 'utf8'); };
    const skillsOf = (w) => (isDict(w) && own(w, 'skills') ? w.skills : []);

    run();
    check('no file while the transcript holds no listing', !exists(out));

    const full = [['blind-review', 'Read a text the way a stranger would'], ['build-it', 'Builds the app and runs its tests'],
      ['tools:deploy', 'Deploy the service'], ['tools:db:migrate', 'Run the migrations'],
      ['docs:write', 'Write the docs'], ['simplify', 'Bundled with Claude Code'],
      ['frontend:test', 'A command in .claude/commands'], ['outside', 'Above the git root']];
    append(listing(full));
    run();
    let w = written();
    const by = new Map(skillsOf(w).map((s) => [dget(s, 'invoke', s.name), s]));
    check('a whole listing fits', truthy(w) && dget(w, 'fits') === true && pyEq(dget(w, 'format'), 1)
      && dget(w, 'agent') === 'claude-code' && typeof dget(w, 'writtenAt') === 'string');
    check('the why says every skill had its full description',
      truthy(w) && dget(w, 'why') === 'Claude Code listed all 8 skills with their full descriptions');
    check('a user skill is found in the config folder, with no invoke name of its own',
      pyEq(by.get('blind-review'), { name: 'blind-review', path: join(cfg, 'skills', 'blind-review', 'SKILL.md') }));
    check('a project skill is found in a .claude/skills above the working folder',
      dget(by.get('build-it') || {}, 'path') === join(proj, '.claude', 'skills', 'build-it', 'SKILL.md'));
    check('a plugin from a directory marketplace is read where it lies, not from the installed copy',
      pyEq(by.get('tools:deploy'), { name: 'deploy', invoke: 'tools:deploy', path: join(place, 'tools', 'skills', 'deploy', 'SKILL.md') }));
    check('a nested plugin skill takes the folders between as parts of its name',
      dget(by.get('tools:db:migrate') || {}, 'path') === join(place, 'tools', 'skills', 'db', 'migrate', 'SKILL.md'));
    check('a plugin from another marketplace is read from its installed copy, in the folders its manifest names',
      dget(by.get('docs:write') || {}, 'path') === join(cache, 'docs', '2.0', 'extra', 'write', 'SKILL.md'));
    check('a bundled skill, a command and a skill above the git root are left out, having no SKILL.md found',
      !['simplify', 'frontend:test', 'outside'].some((n) => by.has(n)));

    append(listing([['on-purpose', 'Ends on purpose…']], false));
    run();
    w = written();
    check('a listing of changed skills adds to the last whole one, and a description that ends in an ellipsis of '
      + 'its own is not taken for a shortened one', truthy(w) && dget(w, 'fits') === true && skillsOf(w).length === 6);

    const past = Date.now() / 1000 - 1000;
    fs.utimesSync(out, past, past);
    run();
    check('an unchanged list is not written again', Math.abs(fs.statSync(out).mtimeMs / 1000 - past) < 1);

    append(listing([['blind-review', null], ['build-it', 'Builds the app and…'], ['tools:deploy', 'Deploy the service']]));
    run();
    w = written();
    check('a skill with only its name and a shortened description make it not fit',
      truthy(w) && dget(w, 'fits') === false
      && dget(w, 'why') === 'Claude Code listed 1 of 3 skills with only their name and 1 description shortened'
      && skillsOf(w).length === 3);

    put(join(cwd, '.claude', 'settings.local.json'), json_dumps({ skillOverrides: { 'blind-review': 'name-only' } }));
    run();
    w = written();
    check('a skill the user set to name-only does not count as cut',
      truthy(w) && dget(w, 'fits') === false && dget(w, 'why') === 'Claude Code listed 1 description shortened');
    fs.unlinkSync(join(cwd, '.claude', 'settings.local.json'));

    const other = `${EXAMPLE_SESSION_ID.slice(0, -1)}1`;
    const lone = join(tmp, 'lone.jsonl');
    put(lone, listing([['blind-review', 'Read a text the way a stranger would']], false));
    run(other, cwd, lone);
    check('changed skills with no whole listing to add them to give no file', written(other) === null);

    const big = join(tmp, 'big.jsonl');
    put(big, listing(full));
    const filler = `${json_dumps({ type: 'assistant', message: { content: [{ type: 'text', text: 'x'.repeat(4000) }] } })}\n`;
    fs.appendFileSync(big, filler.repeat(Math.floor(SCAN_MAX / filler.length) + 10), 'utf8');
    const third = `${EXAMPLE_SESSION_ID.slice(0, -1)}2`;
    run(third, cwd, big);
    check('a listing further back than one run reads gives no file', written(third) === null);
    append(listing([['blind-review', 'Read a text the way a stranger would']]), big);
    run(third, cwd, big);
    w = written(third);
    check('the next whole listing is found once it is written',
      truthy(w) && dget(w, 'fits') === true && pyEq(skillsOf(w).map((s) => s.name), ['blind-review']));

    const fourth = `${EXAMPLE_SESSION_ID.slice(0, -1)}3`;
    put(join(data, 'config.json'), json_dumps({ enabled: false }));
    run(fourth);
    check('nothing is written while the work plan is switched off', written(fourth) === null
      && !exists(join(data, fourth + SKILLS_SEEN_SUFFIX)));
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore_errors */ }
  }
  if (failures.length) {
    io.out(`${failures.length} checks failed\n`);
    return 1;
  }
  io.out('all checks pass\n');
  return 0;
}

module.exports = {
  SKILLS_SEEN_SUFFIX, SKILLS_SUFFIX, open_tail, plan_file, read_payload, settings, side_file, write_quietly,
  FORMAT, AGENT, SCAN_MAX, MARK, ELLIPSIS, NAME_ONLY, MANAGED, MANAGED_DEFAULT,
  config_dir, load_json, as_dict, entries_of, listing_record, apply, complete_lines, scan, settings_files, merged_setting,
  project_skill_dirs, plugin_roots, plugin_skill_dirs, locate, text_of, build, now_iso, respond, main, selftest,
};

if (require.main === module) run_cli(main);
