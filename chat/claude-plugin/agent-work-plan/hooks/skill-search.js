// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/skill-search.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * List the skills a conversation can use that best match a few keywords.
 *
 *     skill-search.js <session id> <keyword> ...
 *
 * The model runs the command line that tell-skill-search.js puts in its note. The script reads the skill list that the
 * extension writes beside the conversation's plan and ranks those skills with skillfind, kept as released in
 * ../vendor/skillfind (Agent Tower's shared/vendor/skillfind.json names the release). Each search goes into skillfind's
 * own search log, unless SKILLFIND_NO_LOG says not to.
 *
 * Results leave out the skill-search skill, which the model is already using.
 */
const fs = require('fs');
const nodePath = require('path');

const { PyFloat, json_dumps, py_float, run_cli } = require('./pycompat');
const { SKILLS_SUFFIX, plan_file, read_skills, side_file } = require('./plan_path');

const WINDOWS = process.platform === 'win32';

// The script's folder; skillfind is beside the plugin's hooks folder, in vendor/skillfind.
const HERE = __dirname;
const VENDOR = nodePath.join(nodePath.dirname(HERE), 'vendor', 'skillfind');
const TOP = 5;
const OWN_NAME = 'skill-search';
const DESCRIPTION_CHARS = 300;
const USAGE = 'usage: skill-search.js <session id> <keyword> ...';

const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* Where search() writes skillfind's problems, as Python's sys.stderr: main() points it at the io it was given. */
let stderr = (t) => DEFAULT_IO.err(t);

/* ── Python's values ── */

/* The name Python gives the type of `v`, a value json.load can give. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'function') return 'function';
  return 'dict';
}

/* An exception under Python's class name `name`. */
function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const has = (d, key) => Object.prototype.hasOwnProperty.call(d, key) && d[key] !== undefined;
/* d.get(key), raising what Python raised when `d` is not a dict. */
function pget(d, key) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return has(d, key) ? d[key] : null;
}
/* d[key], raising what Python raised when it is not there. */
function pitem(d, key) {
  if (Array.isArray(d)) throw new TypeError('list indices must be integers or slices, not str');
  if (!isDict(d)) throw new TypeError(`'${typeName(d)}' object is not subscriptable`);
  if (!has(d, key)) throw pyError('KeyError', reprStr(key));
  return d[key];
}

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* The number Python reads `v` as in arithmetic and comparisons (a bool as 0 or 1), or null for one that is not a number. */
function numeric(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  if (v instanceof PyFloat) return v.value;
  return null;
}
/* Whether `v` is an int to Python (a bool is one). */
const isInt = (v) => typeof v === 'boolean' || (typeof v === 'number' && Number.isInteger(v));

const hex = (n, width) => n.toString(16).padStart(width, '0');

/* repr() of a str. */
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
function reprStr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const c of s) {
    const n = c.codePointAt(0);
    if (c === quote || c === '\\') out += `\\${c}`;
    else if (c === '\t') out += '\\t';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (n < 0x20 || n === 0x7f) out += `\\x${hex(n, 2)}`;
    else if (n < 0x7f || c === ' ' || !NOT_PRINTABLE.test(c)) out += c;
    else out += n <= 0xff ? `\\x${hex(n, 2)}` : n <= 0xffff ? `\\u${hex(n, 4)}` : `\\U${hex(n, 8)}`;
  }
  return out + quote;
}

/* str() of a float. */
function floatStr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  return json_dumps(py_float(n));
}

/* repr() of a value json.load can give. */
function pyRepr(v) {
  if (typeof v === 'string') return reprStr(v);
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v instanceof PyFloat) return floatStr(v.value);
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return floatStr(v);
    return Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString();
  }
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str() of a value json.load can give. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* "%d" % v. */
function percentD(v) {
  const n = numeric(v);
  if (n === null) throw new TypeError(`%d format: a number is required, not ${typeName(v)}`);
  if (Number.isNaN(n)) throw pyError('ValueError', 'cannot convert float NaN to integer');
  if (!Number.isFinite(n)) throw pyError('OverflowError', 'cannot convert float infinity to integer');
  const t = Math.trunc(n) || 0;
  return Math.abs(t) < 1e21 ? String(t) : BigInt(t).toString();
}

/* " ".join(words), raising what Python raised for an item that is not a str. */
function joinWords(words) {
  const list = typeof words === 'string' ? [...words] : Array.isArray(words) ? words : null;
  if (list === null) throw new TypeError('can only join an iterable');
  list.forEach((w, i) => {
    if (typeof w !== 'string') throw new TypeError(`sequence item ${i}: expected str instance, ${typeName(w)} found`);
  });
  return list.join(' ');
}

/* ── str's whitespace ── */

/* The characters str.isspace() is true of, which strip() and split() take away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
const isSpace = (c) => c.length === 1 && SPACE.includes(c);

/* s.strip(), raising what Python raised when `s` is not a str. */
function strip(s) {
  if (typeof s !== 'string') throw pyError('AttributeError', `'${typeName(s)}' object has no attribute 'strip'`);
  let i = 0;
  let j = s.length;
  while (i < j && isSpace(s[i])) i += 1;
  while (j > i && isSpace(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* s.rstrip(). */
function rstrip(s) {
  let j = s.length;
  while (j > 0 && isSpace(s[j - 1])) j -= 1;
  return s.slice(0, j);
}

/* s.split(), raising what Python raised when `s` is not a str. */
function split(s) {
  if (typeof s !== 'string') throw pyError('AttributeError', `'${typeName(s)}' object has no attribute 'split'`);
  const out = [];
  let word = '';
  for (const c of s) {
    if (isSpace(c)) {
      if (word) out.push(word);
      word = '';
    } else word += c;
  }
  if (word) out.push(word);
  return out;
}

/* ── os.path ── */

/* os.fspath(v) for a string: `v` itself, or the TypeError Python raised for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(v)}`);
}

/* posixpath.join(a, *p). */
function posixJoin(a, ...rest) {
  let out = a;
  for (const b of rest) {
    if (b.startsWith('/')) out = b;
    else if (!out || out.endsWith('/')) out += b;
    else out += `/${b}`;
  }
  return out;
}

/* posixpath.split(p): [head, tail], the head without its trailing slashes unless it is only slashes. */
function posixSplit(p) {
  const i = p.lastIndexOf('/') + 1;
  let head = p.slice(0, i);
  const tail = p.slice(i);
  if (head && head !== '/'.repeat(head.length)) head = head.replace(/\/+$/, '');
  return [head, tail];
}

/* posixpath.normpath(p). */
function posixNormpath(p) {
  if (!p) return '.';
  let initial = p.startsWith('/') ? 1 : 0;
  if (initial && p.startsWith('//') && !p.startsWith('///')) initial = 2;
  const out = [];
  for (const comp of p.split('/')) {
    if (!comp || comp === '.') continue;
    if (comp !== '..' || (!initial && !out.length) || (out.length && out[out.length - 1] === '..')) out.push(comp);
    else if (out.length) out.pop();
  }
  return '/'.repeat(initial) + out.join('/') || '.';
}

/* posixpath.abspath(p): against the working directory, normalised. */
const posixAbspath = (p) => posixNormpath(p.startsWith('/') ? p : posixJoin(process.cwd(), p));

/* os.path.islink(p): false for a path that cannot be read. */
function islink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch (_) { return false; }
}

/* posixpath._joinrealpath: `rest` joined to the resolved `path` a part at a time, each link followed; [path, ok], ok
   false when a loop of links stopped it. */
function joinRealpath(path, rest, seen) {
  if (rest.startsWith('/')) {
    rest = rest.slice(1);
    path = '/';
  }
  while (rest) {
    const i = rest.indexOf('/');
    const name = i < 0 ? rest : rest.slice(0, i);
    rest = i < 0 ? '' : rest.slice(i + 1);
    if (!name || name === '.') continue;
    if (name === '..') {
      if (path) {
        const [head, tail] = posixSplit(path);
        path = tail === '..' ? posixJoin(head, '..', '..') : head;
      } else path = '..';
      continue;
    }
    const newpath = posixJoin(path, name);
    if (!islink(newpath)) {
      path = newpath;
      continue;
    }
    if (seen.has(newpath)) {
      path = seen.get(newpath);
      if (path !== null) continue;
      return [posixJoin(newpath, rest), false];
    }
    seen.set(newpath, null);
    const [resolved, ok] = joinRealpath(path, fs.readlinkSync(newpath), seen);
    if (!ok) return [posixJoin(resolved, rest), false];
    seen.set(newpath, resolved);
    path = resolved;
  }
  return [path, true];
}

/* os.path.realpath(p): the links in `p` resolved as far as it exists, the parts that do not exist kept as written, made
   absolute against the working directory. On Windows the system resolves what exists, as Python's ntpath does. */
function realpath(p) {
  const given = fspath(p);
  if (!WINDOWS) return posixAbspath(joinRealpath('', given, new Map())[0]);
  const win = nodePath.win32;
  let cur = win.resolve(given);
  let tail = '';
  for (;;) {
    try {
      let real = fs.realpathSync.native(cur);
      if (real.startsWith('\\\\?\\UNC\\')) real = `\\\\${real.slice(8)}`;
      else if (real.startsWith('\\\\?\\')) real = real.slice(4);
      return tail ? win.join(real, tail) : real;
    } catch (_) {
      const head = win.dirname(cur);
      const name = win.basename(cur);
      if (!name || head === cur) return tail ? win.join(cur, tail) : cur;
      tail = tail ? win.join(name, tail) : name;
      cur = head;
    }
  }
}

/* os.path.isdir(p). */
function isdir(p) {
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

/* ── Arguments ── */

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound as Python binds them: in order, then by name from a last options object. A parameter not given is undefined,
   so that its default applies. With `tail`, the last object is taken as the options only when fewer than `required`
   arguments are given: for a function whose last parameter is itself a dict that may carry a key named like a
   parameter (a skill list's "skills"), as a positional argument it would leave nothing missing. */
function bind(fn, names, required, given, tail = false) {
  const args = [...given];
  const last = args[args.length - 1];
  let named = {};
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype && (!tail || args.length < required)) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) {
      named = last;
      args.pop();
    }
  }
  if (args.length > names.length) {
    const takes = required === names.length ? `${names.length} positional argument${names.length === 1 ? '' : 's'}`
      : `from ${required} to ${names.length} positional arguments`;
    throw new TypeError(`${fn}() takes ${takes} but ${args.length} were given`);
  }
  const out = names.map((_, i) => args[i]);
  for (const [k, v] of Object.entries(named)) {
    const i = names.indexOf(k);
    if (i < args.length) throw new TypeError(`${fn}() got multiple values for argument '${k}'`);
    out[i] = v;
  }
  const missing = names.slice(0, required).filter((k, i) => i >= args.length && !(k in named));
  if (missing.length) {
    const list = missing.map((k) => `'${k}'`);
    const said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    throw new TypeError(`${fn}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${said}`);
  }
  return out;
}

/* `impl` under Python's name `name`, taking its parameters `names` in order or by name, as bind() binds them. */
function kw(name, names, required, impl, { tail = false } = {}) {
  const fn = (...given) => impl(...bind(name, names, required, given, tail));
  Object.defineProperty(fn, 'name', { value: name });
  return fn;
}

/* ── The search ── */

/* The skill list's entries by the real path of their SKILL.md. */
function listedByPath(skills) {
  const out = {};
  const list = pget(skills, 'skills');
  for (const item of Array.isArray(list) ? list : []) {
    if (isDict(item) && typeof pget(item, 'path') === 'string' && item.path) {
      const real = realpath(item.path);
      if (!Object.prototype.hasOwnProperty.call(out, real)) {
        Object.defineProperty(out, real, { value: item, writable: true, enumerable: true, configurable: true });
      }
    }
  }
  return out;
}

/* `text` on one line, its runs of whitespace as one space, cut to `limit` characters with "..." after. */
function oneLine(text, limit) {
  const t = split(pyStr(truthy(text) ? text : '')).join(' ');
  const cps = [...t];
  const lim = numeric(limit);
  if (lim === null) throw new TypeError(`'<=' not supported between instances of 'int' and '${typeName(limit)}'`);
  if (cps.length <= lim) return t;
  if (!isInt(limit)) throw new TypeError('slice indices must be integers or None or have an __index__ method');
  const end = lim < 0 ? Math.max(0, cps.length + lim) : lim;
  return `${rstrip(cps.slice(0, end).join(''))}...`;
}

/* "N skill" or "N skills". */
function countedImpl(n) {
  return `${percentD(n)} skill${numeric(n) === 1 ? '' : 's'}`;
}

/* The text the model reads. */
function reportImpl(keywords, results, total, skills) {
  const asked = joinWords(keywords);
  if (!truthy(results)) {
    return `No skill matched ${asked} among the ${countedImpl(total)} this conversation can use. Carry on without one, or search once more `
      + 'with other words.';
  }
  const byPath = listedByPath(skills);
  const lines = [`Best matches for ${asked} among the ${countedImpl(total)} this conversation can use:`];
  const rows = typeof results === 'string' ? [...results] : results;
  if (!Array.isArray(rows)) throw new TypeError(`'${typeName(results)}' object is not iterable`);
  rows.forEach((r, i) => {
    const real = realpath(pitem(r, 'path'));
    const item = Object.prototype.hasOwnProperty.call(byPath, real) ? byPath[real] : {};
    const got = pget(item, 'name');
    const name = pyStr(truthy(got) ? got : '');
    const call = pitem(r, 'name');
    lines.push(`${i + 1}. ${pyStr(call)}${name && name !== call ? ` (named ${name})` : ''}`);
    const description = pget(r, 'description');
    if (truthy(description)) lines.push(`   ${oneLine(description, DESCRIPTION_CHARS)}`);
    const where = pitem(r, 'path');
    if (typeof where !== 'string') throw new TypeError(`can only concatenate str (not "${typeName(where)}") to str`);
    lines.push(`   ${where}`);
  });
  return lines.join('\n');
}

/* [exit status, text to print] for one search. */
function searchImpl(session, keywords, directory = null) {
  const plan = plan_file({ session_id: session }, directory);
  if (!truthy(plan)) return [2, `${USAGE}\n${pyRepr(session)} is not a session id.`];
  const skills = read_skills(plan);
  if (skills === null || skills === undefined) {
    return [0, `This conversation has no skill list yet (${side_file(plan, SKILLS_SUFFIX)}), so there is nothing to search. Carry on without `
      + 'one.'];
  }
  if (!isdir(nodePath.join(VENDOR, 'skillfind'))) return [1, `skillfind is not beside this script (${VENDOR}), so nothing was searched.`];
  const cli = require(nodePath.join(VENDOR, 'skillfind', 'cli.js'));
  const store = require(nodePath.join(VENDOR, 'skillfind', 'store.js'));
  const [results, total, problems] = cli.search(keywords, { catalogs: [side_file(plan, SKILLS_SUFFIX)], k: TOP, exclude: [OWN_NAME] });
  for (const p of problems) stderr(`skill-search: ${pyStr(p)}\n`);
  if (!store.logging_disabled()) store.append_log(store.cache_dir(), keywords, results);
  return [0, reportImpl(keywords, results, total, skills)];
}

const listed_by_path = kw('listed_by_path', ['skills'], 1, listedByPath, { tail: true });
const one_line = kw('one_line', ['text', 'limit'], 2, oneLine);
const counted = kw('counted', ['n'], 1, countedImpl);
const report = kw('report', ['keywords', 'results', 'total', 'skills'], 4, reportImpl, { tail: true });
const search = kw('search', ['session', 'keywords', 'directory'], 2, searchImpl);

function main(argv, io = DEFAULT_IO) {
  const given = argv === null || argv === undefined ? (io && io.argv) || DEFAULT_IO.argv : argv;
  const args = [...given];
  const keywords = [];
  for (const a of args.slice(1)) keywords.push(...split(a));
  const saved = stderr;
  stderr = io.err;
  try {
    if (!args.length || !keywords.length) {
      io.err(`${USAGE}\n`);
      return 2;
    }
    const [status, text] = searchImpl(strip(args[0]), keywords);
    (status === 0 ? io.out : io.err)(`${text}\n`);
    return status;
  } finally {
    stderr = saved;
  }
}

module.exports = { HERE, VENDOR, TOP, OWN_NAME, DESCRIPTION_CHARS, USAGE, listed_by_path, one_line, counted, report, search, main };

if (require.main === module) run_cli(main);
