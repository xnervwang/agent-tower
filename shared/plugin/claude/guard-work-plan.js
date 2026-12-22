// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/guard-work-plan.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Refuse a write to the work plan that carries a description longer than the view will show, or a question that asks
 * more than one thing.
 *
 * The limit itself is explained in the skill: a description is what the next person needs in order to pick the task up,
 * not the story of how the task got there, and given room the story is what gets written. Until now the limit lived in
 * two places that both come after the fact - the skill asking for it, and the view cutting what it was given. Neither
 * stops an over-long description from being written, and the one that cuts it does so where the reader is, not where the
 * writer is.
 *
 * So this refuses the write. The criterion is exactly the one the view uses, which is the only way the two can agree:
 * what is rejected here is precisely what would have been cut there.
 *
 * What it does not cover: a plan file written through Bash - a heredoc, python -c, sed. Finding a JSON payload inside a
 * shell command is not something that can be done reliably, and a gate that half-reads shell would refuse legitimate
 * commands while still missing the ones that mattered. The tools that actually write this file are Write and Edit.
 *
 * It runs before every Write and Edit, and nearly all of them are to some other file. Requiring plan_path is most of
 * what the hook costs, so the event is read and the path judged with Node's own modules first (may_be_plan), and
 * plan_path is required only for a write that could be to a plan.
 */
const fs = require('fs');
const nodePath = require('path');

const { PyFloat, json_dumps, run_cli } = require('./pycompat');

const WINDOWS = process.platform === 'win32';

// Enough of a title to recognise the row by; a rejection has to say which description, not merely that there was one.
const TITLE_SHOWN = 60;

/* ── Python's reading of values ── */

/* An exception under Python's class name `name`. */
function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* Python's name for the type of `v`, as its messages give it. */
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

/* Whether `v` is what json.loads gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* Whether dict `d` has `key` of its own. */
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key) on a dict: its value at `key`, or null. */
const get = (d, key) => (has(d, key) ? d[key] : null);
/* d.get(key), raising what Python raised when `d` is not a dict. */
function pget(d, key) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return get(d, key);
}

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'number') return v !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* s[:n], in code points. */
function cpHead(s, n) {
  let out = '';
  let count = 0;
  for (const c of s) {
    if (count >= n) break;
    out += c;
    count += 1;
  }
  return out;
}

const NOT_PRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;

/* repr() of a str. */
function reprStr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    const hex = (width) => cp.toString(16).padStart(width, '0');
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (cp < 0x20 || cp === 0x7f) out += `\\x${hex(2)}`;
    else if (cp < 0x7f || !NOT_PRINTABLE.test(ch)) out += ch;
    else if (cp <= 0xff) out += `\\x${hex(2)}`;
    else if (cp <= 0xffff) out += `\\u${hex(4)}`;
    else out += `\\U${hex(8)}`;
  }
  return out + quote;
}

/* repr() of float `n`: the shortest form that reads back as `n`, in exponent form below 1e-4 and from 1e16. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = String(n);
  return s.includes('.') ? s : `${s}.0`;
}

/* repr(v) and str(v) of a value loads() gave: there a whole number stands for an int, a PyFloat for a float. */
function pyRepr(v) {
  return typeof v === 'string' ? reprStr(v) : pyStr(v);
}
function pyStr(v) {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v instanceof PyFloat) return floatRepr(v.value);
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return floatRepr(v);
    return Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString();
  }
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
}

/* ── json.loads ── */

const JSON_SPACE = /[ \t\n\r]*/y;
const JSON_NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_PLAIN = /[^"\\\x00-\x1f]*/y;
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const JSON_CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => new PyFloat(NaN)],
  ['Infinity', () => new PyFloat(Infinity)], ['-Infinity', () => new PyFloat(-Infinity)]];

/* The number of code points in `s`. */
function cpLength(s) {
  let n = 0;
  for (const _ of s) n += 1; // eslint-disable-line no-unused-vars
  return n;
}

/* json.loads(text), as Python's decoder reads it: a whole number as a number, one written with a fraction or an
   exponent, and NaN, Infinity and -Infinity, as PyFloat, so that str() of each is what Python gives; anything else
   raises JSONDecodeError with Python's words and position. Kept here rather than taken from plan_path, which this hook
   requires only for a write that may be to a plan. */
function loads(s) {
  if (typeof s !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${typeName(s)}`);
  const refuse = (what, at) => {
    const pos = cpLength(s.slice(0, at));
    const before = s.slice(0, at);
    const line = before.split('\n').length;
    const column = pos - cpLength(before.slice(0, before.lastIndexOf('\n') + 1)) + 1;
    throw pyError('JSONDecodeError', `${what}: line ${line} column ${column} (char ${pos})`);
  };
  if (s.startsWith('\ufeff')) refuse('Unexpected UTF-8 BOM (decode using utf-8-sig)', 0);
  let i = 0;
  const skip = () => { JSON_SPACE.lastIndex = i; JSON_SPACE.exec(s); i = JSON_SPACE.lastIndex; };
  const string = () => {
    const begin = i;
    i += 1;
    let out = '';
    for (;;) {
      JSON_PLAIN.lastIndex = i;
      JSON_PLAIN.exec(s);
      out += s.slice(i, JSON_PLAIN.lastIndex);
      i = JSON_PLAIN.lastIndex;
      const ch = s[i];
      if (ch === '"') { i += 1; return out; }
      if (ch === undefined) refuse('Unterminated string starting at', begin);
      if (ch !== '\\') refuse('Invalid control character at', i);
      const e = s[i + 1];
      if (e === 'u') {
        const h = s.slice(i + 2, i + 6);
        if (!/^[0-9A-Fa-f]{4}$/.test(h)) refuse('Invalid \\uXXXX escape', i + 1);
        out += String.fromCharCode(parseInt(h, 16));
        i += 6;
      } else if (e !== undefined && Object.prototype.hasOwnProperty.call(JSON_ESCAPES, e)) {
        out += JSON_ESCAPES[e];
        i += 2;
      } else refuse('Invalid \\escape', i);
    }
  };
  const value = () => {
    const ch = s[i];
    if (ch === '"') return string();
    if (ch === '{') {
      i += 1;
      skip();
      const o = {};
      if (s[i] === '}') { i += 1; return o; }
      for (;;) {
        if (s[i] !== '"') refuse('Expecting property name enclosed in double quotes', i);
        const k = string();
        skip();
        if (s[i] !== ':') refuse("Expecting ':' delimiter", i);
        i += 1;
        skip();
        const v = value();
        Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
        skip();
        if (s[i] === '}') { i += 1; return o; }
        if (s[i] !== ',') refuse("Expecting ',' delimiter", i);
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
        if (s[i] !== ',') refuse("Expecting ',' delimiter", i);
        i += 1;
        skip();
      }
    }
    for (const [word, make] of JSON_CONSTANTS) if (s.startsWith(word, i)) { i += word.length; return make(); }
    JSON_NUMBER.lastIndex = i;
    const m = JSON_NUMBER.exec(s);
    if (!m) refuse('Expecting value', i);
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
  if (i !== s.length) refuse('Extra data', i);
  return got;
}

/* ── os.path ── */

const SEPS = WINDOWS ? '\\/' : '/';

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

/* os.path.split(p). */
function split(p) {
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
const dirname = (p) => split(p)[0];
const basename = (p) => split(p)[1];

/* posixpath.join(a, ...parts). */
function joinPosix(a, ...parts) {
  let out = a;
  for (const b of parts) {
    if (b.startsWith('/')) out = b;
    else if (!out || out.endsWith('/')) out += b;
    else out += `/${b}`;
  }
  return out;
}

/* posixpath.normpath(p). */
function normpath(p) {
  if (p === '') return '.';
  let initial = p.startsWith('/') ? 1 : 0;
  if (initial && p.startsWith('//') && !p.startsWith('///')) initial = 2;
  const comps = [];
  for (const comp of p.split('/')) {
    if (comp === '' || comp === '.') continue;
    if (comp !== '..' || (!initial && !comps.length) || (comps.length && comps[comps.length - 1] === '..')) comps.push(comp);
    else if (comps.length) comps.pop();
  }
  return '/'.repeat(initial) + comps.join('/') || '.';
}

/* posixpath.abspath(p). */
const abspath = (p) => normpath(p.startsWith('/') ? p : joinPosix(process.cwd(), p));

/* os.path.islink(p) as the realpath below asks it: a path Node refuses outright (one holding a NUL) raises, as Python's
   lstat raises ValueError for it; any other failure is not a link. */
function islink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch (e) {
    if (e && e.code === 'ERR_INVALID_ARG_VALUE') throw pyError('ValueError', 'embedded null byte');
    return false;
  }
}

/* posixpath._joinrealpath(path, rest, seen): [the path with each symbolic link resolved, whether all of them were]. A
   part that does not exist is kept as it is written; a loop stops the resolving there. */
function joinRealpath(path, rest, seen) {
  let p = path;
  let r = rest;
  if (r.startsWith('/')) {
    r = r.slice(1);
    p = '/';
  }
  while (r) {
    const at = r.indexOf('/');
    const name = at < 0 ? r : r.slice(0, at);
    r = at < 0 ? '' : r.slice(at + 1);
    if (!name || name === '.') continue;
    if (name === '..') {
      if (p) {
        const [head, tail] = split(p);
        p = tail === '..' ? joinPosix(head, '..', '..') : head;
      } else p = '..';
      continue;
    }
    const newpath = joinPosix(p, name);
    if (!islink(newpath)) {
      p = newpath;
      continue;
    }
    if (seen.has(newpath)) {
      const known = seen.get(newpath);
      if (known !== null) {
        p = known;
        continue;
      }
      return [joinPosix(newpath, r), false];
    }
    seen.set(newpath, null);
    let ok;
    [p, ok] = joinRealpath(p, fs.readlinkSync(newpath), seen);
    if (!ok) return [joinPosix(p, r), false];
    seen.set(newpath, p);
  }
  return [p, true];
}

/* os.path.realpath(p). On Windows: the longest part of the absolute path that exists, resolved by the file system, with
   the rest as it is written. */
function realpath(p) {
  if (typeof p !== 'string') throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(p)}`);
  if (!WINDOWS) return abspath(joinRealpath('', p, new Map())[0]);
  if (p.includes('\u0000')) throw pyError('ValueError', 'embedded null character in path');
  const full = nodePath.win32.resolve(p);
  const tail = [];
  let head = full;
  for (;;) {
    try {
      return nodePath.win32.join(fs.realpathSync.native(head), ...tail);
    } catch (_) {
      const up = nodePath.win32.dirname(head);
      if (up === head) return full;
      tail.unshift(nodePath.win32.basename(head));
      head = up;
    }
  }
}

/* open(path, "r", encoding="utf-8").read(): strict UTF-8, its BOM kept, \r\n and \r read as \n. */
function readText(path) {
  if (typeof path !== 'string') throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(path)}`);
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(path));
  return text.replace(/\r\n?/g, '\n');
}

/* ── str.count and str.replace ── */

const isHigh = (c) => c >= 0xd800 && c <= 0xdbff;
const isLow = (c) => c >= 0xdc00 && c <= 0xdfff;
/* Whether index `i` of `s` falls between the two halves of a surrogate pair, which Python's str holds as one character. */
const splitsPair = (s, i) => i > 0 && i < s.length && isHigh(s.charCodeAt(i - 1)) && isLow(s.charCodeAt(i));

/* Where the occurrences of `old` in `s` start, at most `limit` of them, as str.count and str.replace find them: from the
   left, not overlapping, on whole characters. An empty `old` occurs before each character and at the end. */
function occurrences(s, old, limit = Infinity) {
  const out = [];
  if (!old) {
    for (let i = 0; out.length < limit; i += isHigh(s.charCodeAt(i)) && isLow(s.charCodeAt(i + 1)) ? 2 : 1) {
      out.push(i);
      if (i >= s.length) break;
    }
    return out;
  }
  let from = 0;
  while (out.length < limit) {
    const at = s.indexOf(old, from);
    if (at < 0) break;
    if (splitsPair(s, at) || splitsPair(s, at + old.length)) {
      from = at + 1;
      continue;
    }
    out.push(at);
    from = at + old.length;
  }
  return out;
}

/* s.replace(old, new) and s.replace(old, new, limit). */
function replace(s, old, neu, limit = Infinity) {
  let out = '';
  let last = 0;
  for (const at of occurrences(s, old, limit)) {
    out += s.slice(last, at) + neu;
    last = at + old.length;
  }
  return out + s.slice(last);
}

/* ── The names taken from plan_path ── */

const PLAN_PATH_NAMES = ['MAX_DETAIL_CHARS', 'MAX_DETAIL_LINES', 'PLAN_NAME', 'SETTING_PREFIX', 'data_dir', 'questions_in',
  'settings'];
// What load_plan_path() took from plan_path, under this module's names for them; null until it has run.
let taken = null;
// plan_path's match_end and py_compile, which this module uses to read Python's patterns as Python reads them.
let matchEnd = null;
let pyCompile = null;

/* Import the names this hook uses from plan_path; called only once a write may be to a plan. */
function load_plan_path() {
  const P = require('./plan_path');
  for (const name of [...PLAN_PATH_NAMES, 'detail_over']) {
    if (P[name] === undefined) throw pyError('ImportError', `cannot import name '${name}' from 'plan_path'`);
  }
  const got = {};
  for (const name of PLAN_PATH_NAMES) got[name] = P[name];
  got.over = P.detail_over;
  taken = got;
  matchEnd = P.match_end;
  pyCompile = P.py_compile;
}

/* A name load_plan_path() sets, or the NameError Python raised for using it before then. */
function need(name) {
  if (taken === null) throw pyError('NameError', `name '${name}' is not defined`);
  return taken[name];
}

/* ── The hook ── */

/* Standard input and output when main() is called without a script's io (pycompat run_cli). */
const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* Reads the hook's event from standard input as UTF-8, as plan_path.read_payload does; plan_path is not required yet
   at this point. */
function read_event(io = DEFAULT_IO) {
  return loads(io.stdin());
}

/* Whether `path` could be a plan by guarded()'s test, which compares the name the real path ends in: only a name ending
   in .json, or a symbolic link that may resolve to one, can pass it. */
function may_be_plan(path) {
  if (typeof path !== 'string' || !path) return false;
  try {
    return path.endsWith('.json') || islink(path);
  } catch (_) {
    return false;
  }
}

function several(question) {
  const n = typeof question === 'string' ? need('questions_in')(question) : 0;
  return n > 1 ? `${n} questions in one` : '';
}

/* [title, how] for every row whose description is too long or whose question has several question marks. `depth` may
   also be given as { depth }. */
function walk(nodes, found, depth = 0) {
  let d = depth;
  if (isDict(d)) d = has(d, 'depth') ? d.depth : 0;
  if (d > 16 || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!isDict(node)) continue;
    const title = cpHead(pyStr(or(get(node, 'title'), '(untitled)')), TITLE_SHOWN);
    for (const how of [need('over')(or(get(node, 'detail'), '')), several(get(node, 'question'))]) {
      if (!truthy(how)) continue;
      if (!Array.isArray(found)) throw pyError('AttributeError', `'${typeName(found)}' object has no attribute 'append'`);
      found.push([title, how]);
    }
    walk(get(node, 'children'), found, d + 1);
  }
  return null;
}

/* The offending rows in a whole plan file, or null when this is not one.

   A document with no list of nodes in it is not a plan, whatever else it parses as - so it is reported as unreadable
   rather than as clean. Returning an empty answer for it would say the opposite: an over-long description under a key
   spelled some other way would have been let through in silence, which is the one outcome this must not produce. */
function from_json(body) {
  let parsed;
  try {
    parsed = loads(body);
  } catch (_) {
    return null;
  }
  if (!isDict(parsed) || !Array.isArray(get(parsed, 'nodes'))) return null;
  const found = [];
  walk(get(parsed, 'nodes'), found);
  return found;
}

/* re.findall(pattern, text) for a pattern with one group: that group of each match. */
function findall(pattern, text) {
  if (typeof text !== 'string') throw new TypeError('expected string or bytes-like object');
  const re = pyCompile(pattern);
  return [...text.matchAll(new RegExp(re.source, `${re.flags}g`))].map((m) => m[1]);
}

/* The offending rows in a piece of a plan file, found by reading the JSON strings assigned to "detail".

   For an Edit whose result could not be assembled. A description is written as one JSON string, so the value is intact
   here even though the document around it is not; what is lost is the title next to it, hence the placeholder. */
function from_fragment(body) {
  const found = [];
  for (const [key, rule] of [['detail', need('over')], ['question', several]]) {
    for (const raw of findall(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`, body)) {
      let how;
      try {
        how = rule(loads(raw));
      } catch (_) {
        continue;
      }
      if (truthy(how)) found.push(['(a row in this edit)', how]);
    }
  }
  return found;
}

/* The file as this edit would leave it, or null when that cannot be worked out. */
function after_edit(path, tool_input) {
  const old = pget(tool_input, 'old_string');
  const neu = pget(tool_input, 'new_string');
  if (typeof old !== 'string' || typeof neu !== 'string') return null;
  let body;
  try {
    body = readText(path);
  } catch (_) {
    return null;
  }
  if (truthy(pget(tool_input, 'replace_all'))) return replace(body, old, neu);
  // Exactly one occurrence is also Edit's own requirement, so anything else is a call that will fail on its own terms.
  if (occurrences(body, old, 2).length !== 1) return null;
  return replace(body, old, neu, 1);
}

/* Whether this path is a work plan: the plugin's own data directory, and a name a plan is given. */
function guarded(path) {
  if (typeof path !== 'string' || !path) return false;
  let here;
  try {
    here = realpath(path);
  } catch (_) {
    return false;
  }
  if (dirname(here) !== realpath(need('data_dir')())) return false;
  return Boolean(matchEnd(need('PLAN_NAME'), basename(here)));
}

/* The answer that refuses the call, with `reason`, for the event `payload`. */
function deny(payload, reason) {
  return `${json_dumps({ hookSpecificOutput: {
    hookEventName: has(payload, 'hook_event_name') ? payload.hook_event_name : 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reason,
  } })}\n`;
}

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  let payload;
  try {
    payload = read_event(io);
  } catch (_) {
    return 0;
  }
  // Valid JSON that is not an object parses without complaint, so the guard above does not cover it. A hook that ends
  // in a stack trace puts its own failure in front of the reader, in place of the tool call it was asked about.
  if (!isDict(payload)) return 0;
  const tool = get(payload, 'tool_name');
  const tool_input = or(get(payload, 'tool_input'), {});
  if ((tool !== 'Write' && tool !== 'Edit') || !isDict(tool_input)) return 0;
  const path = get(tool_input, 'file_path');
  if (!may_be_plan(path)) return 0;
  load_plan_path();
  if (!guarded(path)) return 0;

  // Switched off, this is the one place that can still stop a plan being kept. The other two hooks fall silent, but the
  // skill's description stays in front of the model while the plugin is loaded, so an agent can decide on its own to
  // maintain the file - and a plan kept where nobody can see it is the cost of the feature with none of the use. Said
  // out loud rather than refused in silence, or the next thing tried is a way around it.
  if (!truthy(need('settings')().enabled)) {
    io.out(deny(payload,
      `Work plans are switched off for this editor (${need('SETTING_PREFIX')}.workPlan), so nothing reads this file and `
      + 'the view for it is hidden. Do not keep one, and do not work around this by writing somewhere else: '
      + 'track what is left in your reply instead. Turn the setting back on to use plans again.'));
    return 0;
  }

  let found;
  if (tool === 'Write') {
    let body = get(tool_input, 'content');
    body = typeof body === 'string' ? body : '';
    found = from_json(body);
    if (found === null) {
      // Not valid JSON at all. That is a defect in what wrote it, but it is not this gate's business: refusing here
      // would mean this hook decides what a plan file may contain, which is a much larger claim.
      found = from_fragment(body);
    }
  } else {
    const result = after_edit(path, tool_input);
    found = result !== null ? from_json(result) : null;
    if (found === null) found = from_fragment(or(get(tool_input, 'new_string'), ''));
  }

  if (!found.length) return 0;

  let rows = found.slice(0, 8).map(([title, how]) => `  - ${title}  (${how})`).join('\n');
  if (found.length > 8) rows += `\n  - ... and ${found.length - 8} more`;
  const asks = found.some(([, how]) => how.endsWith('questions in one'));
  const long_ = found.some(([, how]) => !how.endsWith('questions in one'));
  let reason = `These rows break the work plan's limits:\n${rows}\n\n`;
  if (long_) {
    reason += `A description is limited to ${need('MAX_DETAIL_LINES')} lines and ${need('MAX_DETAIL_CHARS')} characters, `
      + 'and the view cuts it there. It is what the next person needs in order to pick the task up - the user\'s own '
      + 'words, what is already settled, the trap to avoid - not how the task got here. The reasoning belongs in the '
      + 'commit message, a rule that came out of it in that rule, a measurement where the measurement lives. ';
  }
  if (asks) {
    reason += 'Each question needs a row of its own: keep one here and move the others to new rows under this one, '
      + 'waiting on the user. ';
  }
  io.out(deny(payload, `${reason}Then write again.`));
  return 0;
}

module.exports = {
  TITLE_SHOWN, load_plan_path, read_event, may_be_plan, several, walk, from_json, from_fragment, after_edit, guarded,
  main,
};
// The names load_plan_path() sets, which this module has only once it has run, as the Python module's globals.
for (const name of [...PLAN_PATH_NAMES, 'over']) {
  Object.defineProperty(module.exports, name, {
    enumerable: true,
    get: () => {
      if (taken === null) throw pyError('AttributeError', `module 'guard-work-plan' has no attribute '${name}'`);
      return taken[name];
    },
  });
}

if (require.main === module) run_cli(main);
