// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/plan-row.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Change one row of a work plan, or add a row: the state, the note, the description, and the times that go with them.
 *
 *   plan-row.js PLAN set ROW [STATE] [--note TEXT] [--detail TEXT] [--waiting-on WHO] [--question TEXT]
 *                          [--awaits KEY|ROW [--awaits-title TEXT]]
 *   plan-row.js PLAN add STATE TITLE [--under ROW] [--note TEXT] [--waiting-on WHO] [--question TEXT]
 *                          [--awaits KEY|ROW [--awaits-title TEXT]]
 *   plan-row.js PLAN summary TEXT
 *   plan-row.js PLAN status --doing TEXT --progress TEXT --next TEXT
 *
 * ROW is the number shown in front of a row, closed rows counted: 3 is the third row at the top, 2.1 the first one under
 * the second. `--awaits` names what a `waiting` row waits for: another conversation by its key, or another row of this
 * plan by its number (plan_common.AWAITS_ON). `summary` and `status` write the conversation's brief
 * (plan_common.BRIEF_WIDTH). Not a hook: the model runs it, and the injected block gives its full path every turn. In
 * Codex, the plan-mcp server also calls run() for the model's set_row, add_row, set_summary and set_status tools, with
 * an object holding the fields the command line gives (plan, action, row, state, note, detail, waiting_on, question,
 * awaits, awaits_title, title, under, text, doing, progress, next); a field left out counts as not given.
 *
 * It exists because a change of state is one small action, but done by hand it means reading the whole file, changing
 * one field and writing all of it back, usually with a one-off script, and reading the clock first, which is the step
 * that gets skipped or invented. That cost leads a model to save every change for one write at the end of the turn, and
 * `doing` is the one state that cannot wait that long.
 *
 * The caller picks the row and the state. The file is read just before the write and plan_lock is held from that read
 * through the write, so neither a manual edit made a moment earlier nor a concurrent change by another run or the
 * extension is lost.
 *
 * A plan this starts carries the format it writes (plan_common.PLAN_FORMAT). A plan or an archive of a later format is
 * left as it is: the command writes nothing, says so on one line and exits with 1.
 *
 * Every write also moves closed rows out of the plan (plan_common.closed_file says where and why): a subtree whose rows are
 * all closed and were closed more than ARCHIVE_AFTER ago goes to the archive, with a placeholder left in its place. Before
 * a command changes a row, or adds one under it, that row is put back if it or a row above it was moved; at the end of
 * the command it goes back to the archive if it is still closed and old enough.
 *
 * The two files are written in the order that keeps every row in at least one of them for a reader of the plan such as
 * the Agent Tower views: the archive with the rows newly moved into it first, then the plan, then the archive without the
 * rows put back.
 *
 * The command line is read as Python's argparse reads it, and its usage, help and errors are worded and wrapped as
 * argparse words them (the part of argparse this command uses is written out below, with textwrap's line breaking).
 * The values read from the plan are treated as Python treats JSON values: a file is read as strict UTF-8 with Python's
 * words for bytes that are not, JSON as json.loads reads it (5 apart from 5.0, NaN and Infinity taken), str() and repr()
 * of a value are Python's, white space is what str.isspace() takes, and lengths and slices of text count code points.
 */
const fs = require('fs');
const nodePath = require('path');
const { PyFloat, SystemExit, json_dumps, match, py_float, run_cli } = require('./pycompat');
const plan_path = require('./plan_path');

const {
  ARCHIVE_AFTER, ARCHIVED_TITLE_CHARS, AWAITS_ON, AWAITS_TITLE_WORD, AWAITS_WORD, BRIEF_WIDTH, CLOSED_STATES,
  HELD_STATES, MAX_AWAITS_TITLE, MAX_DETAIL_CHARS, MAX_DETAIL_LINES, MAX_QUESTION_CHARS, PLAN_FORMAT, PLAN_NAME,
  ROW_NUMBER, SESSION_HINT, SETTING_PREFIX, STATES, STATUS_PARTS, WAITING_ON, WAITING_ON_WORD, archived, awaits_of,
  children, closed_file, conversation_key, conversation_title, detail_over, epoch, match_end, newer_format, now_stamp,
  own_key, plan_lock, questions_in, refused_write, settings, width, write_atomic,
} = plan_path;

const M = module.exports;
const WINDOWS = process.platform === 'win32';

/* ── Python's reading of values ── */

const isFloat = (v) => v instanceof PyFloat;

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (isFloat(v)) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  return 'dict';
}

/* An exception under Python's class name `name`. */
function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* Whether `v` is what json.loads gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key, fallback) on a dict. */
const getd = (d, key, fallback = null) => (has(d, key) ? d[key] : fallback);
/* A field of the command's arguments, null when it was not given. */
const attr = (args, name) => (args && args[name] !== undefined ? args[name] : null);
/* `v` is None. */
const none = (v) => v === null || v === undefined;

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (none(v)) return false;
  if (typeof v === 'number') return v !== 0;
  if (isFloat(v)) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* d[key] = value, a key "__proto__" kept as a key. */
const put = (d, key, value) => Object.defineProperty(d, key, { value, writable: true, enumerable: true, configurable: true });

/* A shallow copy of dict `d` with its keys in order, as dict(d) makes it. */
function copyDict(d) {
  const out = {};
  for (const k of Object.keys(d)) put(out, k, d[k]);
  return out;
}

/* dict(a, **b): the keys of `a`, then those of `b`, the value of `b` where both have a key. */
function merged(a, b) {
  const out = copyDict(a);
  for (const k of Object.keys(b)) put(out, k, b[k]);
  return out;
}

/* The characters str.isspace() is true of, which strip() and split() take away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
const isSpace = (c) => c.length === 1 && SPACE.includes(c);

/* Python's AttributeError for method `name` of str called on `v`, which is not a str (a value the MCP server passed). */
const notStr = (v, name) => pyError('AttributeError', `'${typeName(v)}' object has no attribute '${name}'`);

/* s.strip(), and s.strip(chars) for a set of characters. */
function strip(s, chars = null) {
  if (typeof s !== 'string') throw notStr(s, 'strip');
  const out = (c) => (chars === null ? isSpace(c) : chars.includes(c));
  let i = 0;
  let j = s.length;
  while (i < j && out(s[i])) i += 1;
  while (j > i && out(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* " ".join(s.split()). */
function collapse(s) {
  if (typeof s !== 'string') throw notStr(s, 'split');
  const words = [];
  let word = '';
  for (const c of s) {
    if (isSpace(c)) {
      if (word) words.push(word);
      word = '';
    } else word += c;
  }
  if (word) words.push(word);
  return words.join(' ');
}

/* len(s), in code points. */
function cpLength(s) {
  let n = 0;
  for (const _ of s) n += 1; // eslint-disable-line no-unused-vars
  return n;
}

/* s[:n] and s[n:], in code points. */
const cpHead = (s, n) => [...s].slice(0, Math.max(0, n)).join('');
const cpTail = (s, n) => [...s].slice(Math.max(0, n)).join('');

const hex = (n, w) => n.toString(16).padStart(w, '0');

/* repr() of a str. */
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
function reprStr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const c of s) {
    const n = c.codePointAt(0);
    if (c === q || c === '\\') out += `\\${c}`;
    else if (c === '\t') out += '\\t';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (n < 0x20 || n === 0x7f) out += `\\x${hex(n, 2)}`;
    else if (n < 0x7f || c === ' ' || !NOT_PRINTABLE.test(c)) out += c;
    else out += n <= 0xff ? `\\x${hex(n, 2)}` : n <= 0xffff ? `\\u${hex(n, 4)}` : `\\U${hex(n, 8)}`;
  }
  return out + q;
}

/* str() of a float. */
function floatStr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  return json_dumps(py_float(n));
}

/* repr() of a value json.loads can give. */
function pyRepr(v) {
  if (typeof v === 'string') return reprStr(v);
  if (none(v)) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (isFloat(v)) return floatStr(v.value);
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return floatStr(v);
    return Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString();
  }
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str() of a value json.loads can give. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* The characters str.isdigit() is true of that are not decimal digits (superscripts, circled digits and the like),
   which int() does not take. */
const DIGIT_ONLY = /[\u{b2}-\u{b3}\u{b9}\u{1369}-\u{1371}\u{19da}\u{2070}\u{2074}-\u{2079}\u{2080}-\u{2089}\u{2460}-\u{2468}\u{2474}-\u{247c}\u{2488}-\u{2490}\u{24ea}\u{24f5}-\u{24fd}\u{24ff}\u{2776}-\u{277e}\u{2780}-\u{2788}\u{278a}-\u{2792}\u{10a40}-\u{10a43}\u{10e60}-\u{10e68}\u{11052}-\u{1105a}\u{1f100}-\u{1f10a}]/u;
const DECIMAL = /\p{Nd}/u;

/* s.isdigit(). */
const isdigit = (s) => s.length > 0 && [...s].every((c) => DECIMAL.test(c) || DIGIT_ONLY.test(c));

/* The value of decimal digit `c`: decimal digits come in runs of ten, 0 to 9, so it is its distance from the start of
   its run, counted in tens. */
function digitValue(c) {
  let start = c.codePointAt(0);
  while (start > 0 && DECIMAL.test(String.fromCodePoint(start - 1))) start -= 1;
  return (c.codePointAt(0) - start) % 10;
}

/* int(s) of a str, as a BigInt: white space around it, a sign, decimal digits of any script with single underscores
   between them; ValueError as Python words it for anything else. */
function pyIntStr(s) {
  const t = strip(s);
  const m = /^([+-]?)((?:\p{Nd}_?)*\p{Nd})$/u.exec(t);
  if (!m || m[2].includes('__')) throw pyError('ValueError', `invalid literal for int() with base 10: ${reprStr(s)}`);
  let n = 0n;
  for (const c of m[2]) if (c !== '_') n = n * 10n + BigInt(digitValue(c));
  return m[1] === '-' ? -n : n;
}
/* int(s) of a str, as a number. */
const pyInt = (s) => Number(pyIntStr(s));

/* ── Paths, as os.path gives them (posixpath, or ntpath on Windows) ── */

/* os.fspath(v) for a string: `v` itself, or the TypeError Python raised for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(v)}`);
}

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
const dirname = (p) => splitPath(fspath(p))[0];
const basename = (p) => splitPath(fspath(p))[1];

/* posixpath.normpath(p): one or two leading slashes kept (three or more are one), "." and ".." resolved. */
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

/* os.path.abspath(p). */
function abspath(p) {
  const s = fspath(p);
  if (WINDOWS) return nodePath.resolve(s);
  if (s.startsWith('/')) return normpath(s);
  const cwd = process.cwd();
  return normpath(cwd.endsWith('/') ? cwd + s : `${cwd}/${s}`);
}

/* ── Errors of the file system ── */

/* The C library's words for an error code, which Python gives as OSError.strerror. */
const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', EIO: 'Input/output error',
  ENXIO: 'No such device or address', EBADF: 'Bad file descriptor', EAGAIN: 'Resource temporarily unavailable',
  ENOMEM: 'Cannot allocate memory', EACCES: 'Permission denied', EFAULT: 'Bad address',
  EBUSY: 'Device or resource busy', EEXIST: 'File exists', EXDEV: 'Invalid cross-device link', ENODEV: 'No such device',
  ENOTDIR: 'Not a directory', EISDIR: 'Is a directory', EINVAL: 'Invalid argument',
  ENFILE: 'Too many open files in system', EMFILE: 'Too many open files', ETXTBSY: 'Text file busy',
  EFBIG: 'File too large', ENOSPC: 'No space left on device', EROFS: 'Read-only file system', EMLINK: 'Too many links',
  ENAMETOOLONG: 'File name too long', ENOTEMPTY: 'Directory not empty', ELOOP: 'Too many levels of symbolic links',
  EOVERFLOW: 'Value too large for defined data type', ESTALE: 'Stale file handle', EDQUOT: 'Disk quota exceeded',
  ENOTSUP: 'Operation not supported', EOPNOTSUPP: 'Operation not supported',
};
/* Where macOS's C library words them differently. */
const STRERROR_DARWIN = {
  ENXIO: 'Device not configured', EBUSY: 'Resource busy', EXDEV: 'Cross-device link',
  ENODEV: 'Operation not supported by device', EOVERFLOW: 'Value too large to be stored in data type',
  ESTALE: 'Stale NFS file handle', EDQUOT: 'Disc quota exceeded', EOPNOTSUPP: 'Operation not supported on socket',
};

/* Whether `e` is an error of the file system that Node's fs raised. */
const isOSError = (e) => !!e && typeof e.code === 'string' && typeof e.errno === 'number';

/* OSError.strerror of an error Node's fs raised. */
function strerror(e) {
  const darwin = process.platform === 'darwin' ? STRERROR_DARWIN[e.code] : undefined;
  const said = /^[A-Z0-9_]+: ([^,]*)/.exec(String(e.message));
  return darwin || STRERROR[e.code] || (said ? said[1].charAt(0).toUpperCase() + said[1].slice(1) : e.code);
}

function isdir(p) {
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}
function exists(p) {
  try { fs.statSync(p); return true; } catch (_) { return false; }
}

/* os.makedirs(name, exist_ok=exist_ok): each missing folder made in turn, the error the first one that fails raised. */
function makedirs(name, exist_ok = false) {
  let [head, tail] = splitPath(fspath(name));
  if (!tail) [head, tail] = splitPath(head);
  if (head && tail && !exists(head)) {
    try {
      makedirs(head, exist_ok);
    } catch (e) {
      if (!(isOSError(e) && e.code === 'EEXIST')) throw e;
    }
    if (tail === '.') return;
  }
  try {
    fs.mkdirSync(name);
  } catch (e) {
    if (!exist_ok || !isdir(name)) throw e;
  }
}

/* ── Reading files ── */

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* Python's UnicodeDecodeError message for the first bytes of `b` that are not UTF-8: where a sequence fails, it is
   reported from its first byte to the byte that broke it, or to the end when the data ends inside it. */
function utf8Fault(b) {
  const n = b.length;
  const cont = (x) => x >= 0x80 && x <= 0xbf;
  const say = (start, end, why) => (end === start + 1
    ? `'utf-8' codec can't decode byte 0x${hex(b[start], 2)} in position ${start}: ${why}`
    : `'utf-8' codec can't decode bytes in position ${start}-${end - 1}: ${why}`);
  const START = 'invalid start byte';
  const CONT = 'invalid continuation byte';
  const END = 'unexpected end of data';
  for (let i = 0; i < n;) {
    const c = b[i];
    if (c < 0x80) i += 1;
    else if (c < 0xc2) return say(i, i + 1, START);
    else if (c < 0xe0) {
      if (n - i < 2) return say(i, n, END);
      if (!cont(b[i + 1])) return say(i, i + 1, CONT);
      i += 2;
    } else if (c < 0xf0) {
      // The second byte of E0 is A0 or more (no overlong form), and of ED less than A0 (no surrogate).
      const bad2 = (x) => !cont(x) || (c === 0xe0 && x < 0xa0) || (c === 0xed && x >= 0xa0);
      if (n - i < 3) return n - i >= 2 && bad2(b[i + 1]) ? say(i, i + 1, CONT) : say(i, n, END);
      if (bad2(b[i + 1])) return say(i, i + 1, CONT);
      if (!cont(b[i + 2])) return say(i, i + 2, CONT);
      i += 3;
    } else if (c < 0xf5) {
      // The second byte of F0 is 90 or more (no overlong form), and of F4 less than 90 (nothing past U+10FFFF).
      const bad2 = (x) => !cont(x) || (c === 0xf0 && x < 0x90) || (c === 0xf4 && x >= 0x90);
      if (n - i < 4) {
        if (n - i >= 2 && bad2(b[i + 1])) return say(i, i + 1, CONT);
        if (n - i >= 3 && !cont(b[i + 2])) return say(i, i + 2, CONT);
        return say(i, n, END);
      }
      if (bad2(b[i + 1])) return say(i, i + 1, CONT);
      if (!cont(b[i + 2])) return say(i, i + 2, CONT);
      if (!cont(b[i + 3])) return say(i, i + 3, CONT);
      i += 4;
    } else return say(i, i + 1, START);
  }
  return "'utf-8' codec can't decode the bytes";
}

/* open(path, encoding="utf-8").read(): strict UTF-8, its BOM kept, \r\n and \r read as \n. */
function readText(path) {
  const buf = fs.readFileSync(fspath(path));
  let text;
  try {
    text = UTF8.decode(buf);
  } catch (_) {
    throw pyError('UnicodeDecodeError', utf8Fault(buf));
  }
  return text.replace(/\r\n?/g, '\n');
}

const JSON_SPACE = /[ \t\n\r]*/y;
const JSON_NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_PLAIN = /[^"\\\x00-\x1f]*/y;
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const JSON_CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => py_float(NaN)],
  ['Infinity', () => py_float(Infinity)], ['-Infinity', () => py_float(-Infinity)]];

/* json.loads(text), as Python's decoder reads it: a whole number as a number, one written with a fraction or an
   exponent, and NaN, Infinity and -Infinity, as PyFloat, so that each is written back as it was read; anything else
   raises JSONDecodeError with Python's words and position. */
function jsonLoads(s) {
  const refuse = (what, at) => {
    const before = s.slice(0, at);
    const pos = cpLength(before);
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
    return py_float(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data', i);
  return got;
}

/* Whether `e` is one Python's json.loads or reading a file as UTF-8 raised as ValueError. */
const isValueError = (e) => !!e && ['JSONDecodeError', 'UnicodeDecodeError'].includes(e.name);

/* ── textwrap.wrap() and fill(), with their defaults ── */

const TW_SPACE = '\\t\\n\\x0b\\x0c\\r ';
const TW_WORD = '\\p{L}\\p{N}_';
const TW_PUNCT = `[${TW_WORD}!"'&.,?]`;
const TW_LETTER = '[\\p{L}\\p{Nl}\\p{No}_]';
/* The chunks a text is broken into: runs of white space, a dash of two or more between words, and words, each of which
   may end after a hyphen inside it. */
const WORDSEP = new RegExp(`([${TW_SPACE}]+|(?<=${TW_PUNCT})-{2,}(?=[${TW_WORD}])|[^${TW_SPACE}]+?(?:-(?:(?<=${TW_LETTER}{2}-)|`
  + `(?<=${TW_LETTER}-${TW_LETTER}-))(?=${TW_LETTER}-?${TW_LETTER})|(?=[${TW_SPACE}]|$)|(?<=${TW_PUNCT})(?=-{2,}[${TW_WORD}])))`, 'u');

/* `text` in lines of at most `wide` code points, the first started with `initial` and the others with `subsequent`. */
function wrap(text, wide, initial = '', subsequent = '') {
  const chunks = text.replace(/[\t\n\x0b\x0c\r]/g, ' ').split(WORDSEP).filter((c) => c).reverse();
  const lines = [];
  if (wide <= 0) throw pyError('ValueError', `invalid width ${wide} (must be > 0)`);
  const last = () => chunks[chunks.length - 1];
  while (chunks.length) {
    const line = [];
    let used = 0;
    const indent = lines.length ? subsequent : initial;
    const room = wide - cpLength(indent);
    if (strip(last()) === '' && lines.length) chunks.pop();
    while (chunks.length) {
      const l = cpLength(last());
      if (used + l > room) break;
      line.push(chunks.pop());
      used += l;
    }
    if (chunks.length && cpLength(last()) > room) {
      // A word longer than any line is cut at the room left on this one.
      const left = room < 1 ? 1 : room - used;
      line.push(cpHead(last(), left));
      chunks[chunks.length - 1] = cpTail(last(), left);
      used = line.reduce((n, c) => n + cpLength(c), 0);
    }
    if (line.length && strip(line[line.length - 1]) === '') {
      used -= cpLength(line[line.length - 1]);
      line.pop();
    }
    if (line.length) lines.push(indent + line.join(''));
  }
  return lines;
}

/* ── The part of argparse this command uses ── */

const SUPPRESS = '==SUPPRESS==';
const OPTIONAL = '?';
const PARSER = 'A...';
const UNRECOGNIZED = '_unrecognized_args';
const NEGATIVE_NUMBER = /^-\p{Nd}+\n?$|^-\p{Nd}*\.\p{Nd}+\n?$/u;

/* The name an error gives an argument: its option strings, else its metavar, else its dest. */
function actionName(action) {
  if (!action) return null;
  if (action.option_strings.length) return action.option_strings.join('/');
  if (![null, SUPPRESS].includes(action.metavar)) return action.metavar;
  if (![null, SUPPRESS].includes(action.dest)) return action.dest;
  return null;
}

class ArgumentError extends Error {
  constructor(action, message) {
    const name = actionName(action);
    super(name === null ? message : `argument ${name}: ${message}`);
    this.name = 'ArgumentError';
  }
}

/* The width help is written for: COLUMNS when it is a positive whole number, else the terminal's when standard output
   is one, else 80; less two. */
function helpWidth(env) {
  let columns = 0;
  try {
    columns = env && typeof env.COLUMNS === 'string' ? pyInt(env.COLUMNS) : 0;
  } catch (_) {
    columns = 0;
  }
  if (!(columns > 0)) columns = process.stdout && process.stdout.isTTY && process.stdout.columns > 0 ? process.stdout.columns : 80;
  return columns - 2;
}

/* The choices of an action as a list: a list's items, or a map's keys. */
const choicesOf = (action) => (action.choices instanceof Map ? [...action.choices.keys()] : action.choices);
const inChoices = (action, v) => (action.choices instanceof Map ? action.choices.has(v) : action.choices.includes(v));

class HelpFormatter {
  constructor(prog, env) {
    const wide = helpWidth(env);
    this._prog = prog;
    this._indent_increment = 2;
    this._max_help_position = Math.min(24, Math.max(wide - 20, 4));
    this._width = wide;
    this._current_indent = 0;
    this._action_max_length = 0;
    this._root_section = { parent: null, heading: null, items: [] };
    this._current_section = this._root_section;
  }

  _indent() { this._current_indent += this._indent_increment; }

  _dedent() { this._current_indent -= this._indent_increment; }

  _format_section(section) {
    if (section.parent !== null) this._indent();
    const help = this._join_parts(section.items.map((f) => f()));
    if (section.parent !== null) this._dedent();
    if (!help) return '';
    const heading = section.heading !== SUPPRESS && section.heading !== null ? `${' '.repeat(this._current_indent)}${section.heading}:\n` : '';
    return this._join_parts(['\n', heading, help, '\n']);
  }

  start_section(heading) {
    this._indent();
    const section = { parent: this._current_section, heading, items: [] };
    this._current_section.items.push(() => this._format_section(section));
    this._current_section = section;
  }

  end_section() {
    this._current_section = this._current_section.parent;
    this._dedent();
  }

  add_text(text) {
    if (text !== SUPPRESS && !none(text)) this._current_section.items.push(() => this._format_text(text));
  }

  add_usage(usage, actions, prefix = null) {
    if (usage !== SUPPRESS) this._current_section.items.push(() => this._format_usage(usage, actions, prefix));
  }

  add_argument(action) {
    if (action.help === SUPPRESS) return;
    const invocations = [this._format_action_invocation(action)];
    for (const sub of this._iter_indented_subactions(action)) invocations.push(this._format_action_invocation(sub));
    const longest = Math.max(...invocations.map(cpLength));
    this._action_max_length = Math.max(this._action_max_length, longest + this._current_indent);
    this._current_section.items.push(() => this._format_action(action));
  }

  add_arguments(actions) {
    for (const action of actions) this.add_argument(action);
  }

  format_help() {
    let help = this._format_section(this._root_section);
    if (help) help = `${strip(help.replace(/\n\n\n+/g, '\n\n'), '\n')}\n`;
    return help;
  }

  _join_parts(parts) {
    return parts.filter((p) => p && p !== SUPPRESS).join('');
  }

  _format_usage(usage, actions, prefix) {
    if (prefix === null) prefix = 'usage: ';
    if (!none(usage)) usage = usage.split('%(prog)s').join(this._prog);
    else if (!actions.length) usage = this._prog;
    else {
      const prog = this._prog;
      const optionals = actions.filter((a) => a.option_strings.length);
      const positionals = actions.filter((a) => !a.option_strings.length);
      const actionUsage = this._format_actions_usage([...optionals, ...positionals]);
      usage = [prog, actionUsage].filter((s) => s).join(' ');
      const textWidth = this._width - this._current_indent;
      if (cpLength(prefix) + cpLength(usage) > textWidth) {
        const PART = /\(.*?\)+(?=\s|$)|\[.*?\]+(?=\s|$)|\S+/g;
        const optParts = this._format_actions_usage(optionals).match(PART) || [];
        const posParts = this._format_actions_usage(positionals).match(PART) || [];
        const getLines = (parts, indent, first = null) => {
          const lines = [];
          let line = [];
          let lineLen = cpLength(first !== null ? first : indent) - 1;
          for (const part of parts) {
            if (lineLen + 1 + cpLength(part) > textWidth && line.length) {
              lines.push(indent + line.join(' '));
              line = [];
              lineLen = cpLength(indent) - 1;
            }
            line.push(part);
            lineLen += cpLength(part) + 1;
          }
          if (line.length) lines.push(indent + line.join(' '));
          if (first !== null) lines[0] = lines[0].slice(indent.length);
          return lines;
        };
        let lines;
        if (cpLength(prefix) + cpLength(prog) <= 0.75 * textWidth) {
          const indent = ' '.repeat(cpLength(prefix) + cpLength(prog) + 1);
          if (optParts.length) lines = [...getLines([prog, ...optParts], indent, prefix), ...getLines(posParts, indent)];
          else if (posParts.length) lines = getLines([prog, ...posParts], indent, prefix);
          else lines = [prog];
        } else {
          const indent = ' '.repeat(cpLength(prefix));
          lines = getLines([...optParts, ...posParts], indent);
          if (lines.length > 1) lines = [...getLines(optParts, indent), ...getLines(posParts, indent)];
          lines = [prog, ...lines];
        }
        usage = lines.join('\n');
      }
    }
    return `${prefix}${usage}\n\n`;
  }

  _format_actions_usage(actions) {
    const parts = [];
    for (const action of actions) {
      if (action.help === SUPPRESS) continue;
      if (!action.option_strings.length) parts.push(this._format_args(action, action.dest));
      else {
        const first = action.option_strings[0];
        let part = action.nargs === 0 ? first : `${first} ${this._format_args(action, action.dest.toUpperCase())}`;
        if (!action.required) part = `[${part}]`;
        parts.push(part);
      }
    }
    let text = parts.join(' ');
    text = text.replace(/([[(]) /g, '$1').replace(/ ([\])])/g, '$1').replace(/[[(] *[\])]/g, '').replace(/\(([^|]*)\)/g, '$1');
    return strip(text);
  }

  _format_text(text) {
    const t = text.includes('%(prog)') ? text.split('%(prog)s').join(this._prog) : text;
    const textWidth = Math.max(this._width - this._current_indent, 11);
    const indent = ' '.repeat(this._current_indent);
    return `${this._fill_text(t, textWidth, indent)}\n\n`;
  }

  _format_action(action) {
    const helpPosition = Math.min(this._action_max_length + 2, this._max_help_position);
    const helpWidth_ = Math.max(this._width - helpPosition, 11);
    const actionWidth = helpPosition - this._current_indent - 2;
    let header = this._format_action_invocation(action);
    const pad = ' '.repeat(Math.max(0, this._current_indent));
    let indentFirst = 0;
    if (!action.help) header = `${pad}${header}\n`;
    else if (cpLength(header) <= actionWidth) header = `${pad}${header}${' '.repeat(actionWidth - cpLength(header))}  `;
    else {
      header = `${pad}${header}\n`;
      indentFirst = helpPosition;
    }
    const parts = [header];
    if (action.help) {
      // The help strings hold no % fields, so each is used as it is.
      const lines = this._split_lines(action.help, helpWidth_);
      parts.push(`${' '.repeat(indentFirst)}${lines[0]}\n`);
      for (const line of lines.slice(1)) parts.push(`${' '.repeat(helpPosition)}${line}\n`);
    } else if (!header.endsWith('\n')) parts.push('\n');
    for (const sub of this._iter_indented_subactions(action)) parts.push(this._format_action(sub));
    return this._join_parts(parts);
  }

  _format_action_invocation(action) {
    if (!action.option_strings.length) return this._metavar(action, action.dest);
    if (action.nargs === 0) return action.option_strings.join(', ');
    const args = this._format_args(action, action.dest.toUpperCase());
    return action.option_strings.map((s) => `${s} ${args}`).join(', ');
  }

  _metavar(action, fallback) {
    if (!none(action.metavar)) return action.metavar;
    if (!none(action.choices)) return `{${choicesOf(action).map(String).join(',')}}`;
    return fallback;
  }

  _format_args(action, fallback) {
    const m = this._metavar(action, fallback);
    if (none(action.nargs)) return m;
    if (action.nargs === OPTIONAL) return `[${m}]`;
    if (action.nargs === PARSER) return `${m} ...`;
    return '';
  }

  * _iter_indented_subactions(action) {
    if (!action._choices_actions) return;
    this._indent();
    yield* action._choices_actions;
    this._dedent();
  }

  _split_lines(text, wide) {
    return wrap(strip(text.replace(/[ \t\n\r\f\v]+/g, ' ')), wide);
  }

  _fill_text(text, wide, indent) {
    return wrap(strip(text.replace(/[ \t\n\r\f\v]+/g, ' ')), wide, indent, indent).join('\n');
  }
}

/* A command line parser, as argparse.ArgumentParser parses and words it, for positionals of one value or an optional
   one, options of one value, -h/--help, and one set of subcommands. Help and usage go to `io`.out() and io.err(); an
   error or a help ends the command with SystemExit, as Python's does. */
class ArgumentParser {
  constructor({ prog, description = null, io }) {
    this.prog = prog;
    this.description = description;
    this.usage = null;
    this.io = io;
    this._actions = [];
    this._option_string_actions = new Map();
    this._positionals = { title: 'positional arguments', actions: [] };
    this._optionals = { title: 'optional arguments', actions: [] };
    this._action_groups = [this._positionals, this._optionals];
    this._has_negative_number_optionals = [];
    this.add_argument('-h', '--help', { kind: 'help', default: SUPPRESS, help: 'show this help message and exit' });
  }

  _formatter() {
    return new HelpFormatter(this.prog, this.io.env);
  }

  add_argument(...given) {
    const opts = given.length && typeof given[given.length - 1] === 'object' ? given.pop() : {};
    const action = {
      option_strings: [], dest: null, nargs: none(opts.nargs) ? null : opts.nargs, default: opts.default === undefined ? null : opts.default,
      choices: none(opts.choices) ? null : opts.choices, required: Boolean(opts.required), help: none(opts.help) ? null : opts.help,
      metavar: none(opts.metavar) ? null : opts.metavar, kind: opts.kind || 'store',
    };
    if (!given.length || (given.length === 1 && given[0][0] !== '-')) {
      action.dest = given[0];
      action.required = ![OPTIONAL, '*'].includes(action.nargs);
    } else {
      action.option_strings = given;
      const long = given.filter((s) => s.length > 1 && s[1] === '-');
      action.dest = opts.dest || (long.length ? long[0] : given[0]).replace(/^-+/, '').replace(/-/g, '_');
    }
    if (action.kind === 'help') {
      action.dest = SUPPRESS;
      action.nargs = 0;
    }
    return this._add_action(action);
  }

  _add_action(action) {
    this._actions.push(action);
    for (const s of action.option_strings) this._option_string_actions.set(s, action);
    for (const s of action.option_strings) {
      if (match(NEGATIVE_NUMBER, s) && !this._has_negative_number_optionals.length) this._has_negative_number_optionals.push(true);
    }
    (action.option_strings.length ? this._optionals : this._positionals).actions.push(action);
    return action;
  }

  add_subparsers({ dest = SUPPRESS } = {}) {
    const formatter = this._formatter();
    formatter.add_usage(this.usage, this._actions.filter((a) => !a.option_strings.length), '');
    const prefix = strip(formatter.format_help());
    const action = {
      option_strings: [], dest, nargs: PARSER, default: null, choices: new Map(), required: false, help: null,
      metavar: null, kind: 'parsers', _choices_actions: [],
    };
    action.add_parser = (name, { help, description = null } = {}) => {
      if (help !== undefined) {
        action._choices_actions.push({
          option_strings: [], dest: name, nargs: null, default: null, choices: null, required: false, help, metavar: name, kind: 'store',
        });
      }
      const parser = new ArgumentParser({ prog: `${prefix} ${name}`, description, io: this.io });
      action.choices.set(name, parser);
      return parser;
    };
    this._actions.push(action);
    this._positionals.actions.push(action);
    return action;
  }

  parse_args(args) {
    const [namespace, extras] = this.parse_known_args(args);
    if (extras.length) this.error(`unrecognized arguments: ${extras.join(' ')}`);
    return namespace;
  }

  parse_known_args(args, namespace = null) {
    const ns = namespace || {};
    for (const action of this._actions) {
      if (action.dest !== SUPPRESS && !Object.prototype.hasOwnProperty.call(ns, action.dest) && action.default !== SUPPRESS) {
        ns[action.dest] = action.default;
      }
    }
    try {
      const extras = this._parse_known_args([...args], ns);
      if (Object.prototype.hasOwnProperty.call(ns, UNRECOGNIZED)) {
        extras.push(...ns[UNRECOGNIZED]);
        delete ns[UNRECOGNIZED];
      }
      return [ns, extras];
    } catch (e) {
      if (e instanceof ArgumentError) this.error(e.message);
      throw e;
    }
  }

  _parse_known_args(argStrings, namespace) {
    const optionIndices = new Map();
    const pattern = [];
    for (let i = 0; i < argStrings.length; i += 1) {
      if (argStrings[i] === '--') {
        pattern.push('-');
        for (i += 1; i < argStrings.length; i += 1) pattern.push('A');
        break;
      }
      const tuple = this._parse_optional(argStrings[i]);
      if (tuple === null) pattern.push('A');
      else {
        optionIndices.set(i, tuple);
        pattern.push('O');
      }
    }
    const argPattern = pattern.join('');
    const seen = new Set();
    const extras = [];

    const takeAction = (action, strings, optionString = null) => {
      seen.add(action);
      const values = this._get_values(action, strings);
      if (values !== SUPPRESS) this._call(action, namespace, values, optionString);
    };

    const consumeOptional = (startIndex) => {
      let [action, optionString, explicit] = optionIndices.get(startIndex);
      const tuples = [];
      let stop;
      for (;;) {
        if (action === null) {
          extras.push(argStrings[startIndex]);
          return startIndex + 1;
        }
        if (explicit !== null) {
          const count = this._match_argument(action, 'A');
          if (count === 0 && [...optionString][1] !== '-') {
            tuples.push([action, [], optionString]);
            // An empty value after -x= has no first character to read as the next option.
            if (explicit === '') throw pyError('IndexError', 'string index out of range');
            optionString = `-${[...explicit][0]}`;
            const rest = cpTail(explicit, 1) || null;
            if (this._option_string_actions.has(optionString)) {
              action = this._option_string_actions.get(optionString);
              explicit = rest;
            } else throw new ArgumentError(action, `ignored explicit argument ${reprStr(explicit)}`);
          } else if (count === 1) {
            stop = startIndex + 1;
            tuples.push([action, [explicit], optionString]);
            break;
          } else throw new ArgumentError(action, `ignored explicit argument ${reprStr(explicit)}`);
        } else {
          const start = startIndex + 1;
          const count = this._match_argument(action, argPattern.slice(start));
          stop = start + count;
          tuples.push([action, argStrings.slice(start, stop), optionString]);
          break;
        }
      }
      for (const [a, strings, s] of tuples) takeAction(a, strings, s);
      return stop;
    };

    let positionals = this._actions.filter((a) => !a.option_strings.length);
    const consumePositionals = (startIndex) => {
      const counts = this._match_arguments_partial(positionals, argPattern.slice(startIndex));
      let at = startIndex;
      counts.forEach((count, k) => {
        const strings = argStrings.slice(at, at + count);
        at += count;
        takeAction(positionals[k], strings);
      });
      positionals = positionals.slice(counts.length);
      return at;
    };

    let startIndex = 0;
    const maxOption = optionIndices.size ? Math.max(...optionIndices.keys()) : -1;
    while (startIndex <= maxOption) {
      const next = Math.min(...[...optionIndices.keys()].filter((k) => k >= startIndex));
      if (startIndex !== next) {
        const end = consumePositionals(startIndex);
        if (end > startIndex) {
          startIndex = end;
          continue;
        }
        startIndex = end;
      }
      if (!optionIndices.has(startIndex)) {
        extras.push(...argStrings.slice(startIndex, next));
        startIndex = next;
      }
      startIndex = consumeOptional(startIndex);
    }
    const stopIndex = consumePositionals(startIndex);
    extras.push(...argStrings.slice(stopIndex));

    const missing = this._actions.filter((a) => !seen.has(a) && a.required).map(actionName);
    if (missing.length) this.error(`the following arguments are required: ${missing.join(', ')}`);
    return extras;
  }

  _call(action, namespace, values, optionString) {
    if (action.kind === 'help') {
      this.io.out(this.format_help());
      throw new SystemExit(0);
    }
    if (action.kind !== 'parsers') {
      namespace[action.dest] = values;
      return;
    }
    const [name, ...rest] = values;
    if (action.dest !== SUPPRESS) namespace[action.dest] = name;
    const parser = action.choices.get(name);
    const [sub, extras] = parser.parse_known_args(rest, null);
    for (const k of Object.keys(sub)) namespace[k] = sub[k];
    if (extras.length) {
      if (!Object.prototype.hasOwnProperty.call(namespace, UNRECOGNIZED)) namespace[UNRECOGNIZED] = [];
      namespace[UNRECOGNIZED].push(...extras);
    }
  }

  _nargs_pattern(action) {
    let p;
    if (none(action.nargs)) p = '(-*A-*)';
    else if (action.nargs === OPTIONAL) p = '(-*A?-*)';
    else if (action.nargs === PARSER) p = '(-*A[-AO]*)';
    else p = `(-*${'A'.repeat(action.nargs).split('').join('-*')}-*)`;
    if (action.option_strings.length) p = p.split('-*').join('').split('-').join('');
    return p;
  }

  _match_argument(action, argPattern) {
    const m = new RegExp(`^${this._nargs_pattern(action)}`).exec(argPattern);
    if (!m) {
      const said = { null: 'expected one argument', [OPTIONAL]: 'expected at most one argument' }[String(action.nargs)];
      throw new ArgumentError(action, said || `expected ${action.nargs} argument${action.nargs === 1 ? '' : 's'}`);
    }
    return m[1].length;
  }

  _match_arguments_partial(actions, argPattern) {
    for (let i = actions.length; i > 0; i -= 1) {
      const m = new RegExp(`^${actions.slice(0, i).map((a) => this._nargs_pattern(a)).join('')}`).exec(argPattern);
      if (m) return m.slice(1).map((g) => g.length);
    }
    return [];
  }

  _parse_optional(arg) {
    if (!arg || arg[0] !== '-') return null;
    if (this._option_string_actions.has(arg)) return [this._option_string_actions.get(arg), arg, null];
    if (cpLength(arg) === 1) return null;
    if (arg.includes('=')) {
      const at = arg.indexOf('=');
      const option = arg.slice(0, at);
      if (this._option_string_actions.has(option)) return [this._option_string_actions.get(option), option, arg.slice(at + 1)];
    }
    const tuples = this._get_option_tuples(arg);
    if (tuples.length > 1) this.error(`ambiguous option: ${arg} could match ${tuples.map((t) => t[1]).join(', ')}`);
    else if (tuples.length === 1) return tuples[0];
    if (match(NEGATIVE_NUMBER, arg) && !this._has_negative_number_optionals.length) return null;
    if (arg.includes(' ')) return null;
    return [null, arg, null];
  }

  _get_option_tuples(optionString) {
    const out = [];
    const chars = [...optionString];
    if (chars[1] === '-') {
      const at = optionString.indexOf('=');
      const prefix = at === -1 ? optionString : optionString.slice(0, at);
      const explicit = at === -1 ? null : optionString.slice(at + 1);
      for (const [s, action] of this._option_string_actions) if (s.startsWith(prefix)) out.push([action, s, explicit]);
    } else {
      const short = chars.slice(0, 2).join('');
      const shortExplicit = chars.slice(2).join('');
      for (const [s, action] of this._option_string_actions) {
        if (s === short) out.push([action, s, shortExplicit]);
        else if (s.startsWith(optionString)) out.push([action, s, null]);
      }
    }
    return out;
  }

  _get_values(action, given) {
    const strings = [...given];
    if (action.nargs !== PARSER) {
      const at = strings.indexOf('--');
      if (at !== -1) strings.splice(at, 1);
    }
    if (!strings.length && action.nargs === OPTIONAL) return action.default;
    if (strings.length === 1 && (none(action.nargs) || action.nargs === OPTIONAL)) {
      this._check_value(action, strings[0]);
      return strings[0];
    }
    if (action.nargs === PARSER) {
      this._check_value(action, strings[0]);
      return strings;
    }
    for (const v of strings) this._check_value(action, v);
    return strings;
  }

  _check_value(action, value) {
    if (!none(action.choices) && !inChoices(action, value)) {
      throw new ArgumentError(action, `invalid choice: ${reprStr(value)} (choose from ${choicesOf(action).map(reprStr).join(', ')})`);
    }
  }

  format_usage() {
    const formatter = this._formatter();
    formatter.add_usage(this.usage, this._actions);
    return formatter.format_help();
  }

  format_help() {
    const formatter = this._formatter();
    formatter.add_usage(this.usage, this._actions);
    formatter.add_text(this.description);
    for (const group of this._action_groups) {
      formatter.start_section(group.title);
      formatter.add_arguments(group.actions);
      formatter.end_section();
    }
    return formatter.format_help();
  }

  error(message) {
    const usage = this.format_usage();
    if (usage) this.io.err(usage);
    this.io.err(`${this.prog}: error: ${message}\n`);
    throw new SystemExit(2);
  }
}

/* ── The command ── */

class Refused extends Error {
  constructor(message) {
    super(message);
    this.name = 'Refused';
  }
}

// The word that stands for an empty --waiting-on, for an agent that has one (Antigravity: plan_agent.js).
const WAITING_ON_NONE = plan_path.WAITING_ON_NONE !== undefined ? plan_path.WAITING_ON_NONE : null;

/* The number one part of a row number gives, or null when it is not all digits; int() raises, as Python's does, for a
   digit that is not a decimal one (a superscript, a circled digit). */
function wholeOf(part) {
  return isdigit(part) ? pyInt(part) : null;
}

/* The row a number names, counted the way the injected block and the tree count it, or null. */
function find(nodes, number) {
  let node = null;
  let level = nodes;
  for (const part of String(number).split('.')) {
    const n = wholeOf(part);
    if (n === null || n < 1) return null;
    const i = n - 1;
    if (!Array.isArray(level) || i >= level.length || !isDict(level[i])) return null;
    node = level[i];
    level = getd(node, 'children');
  }
  return node;
}

/* Put a row in a state, with the times that belong to it.

   `since` says when the row entered the state it is in, which is how long a `doing` or a `waiting` row has been one.
   `closed` belongs to the two closed states only: a row reopened keeps nothing claiming it had ended. */
function enter(node, state, now) {
  node.state = state;
  node.since = now;
  if (CLOSED_STATES.includes(state)) node.closed = now;
  else delete node.closed;
}

function note(node, text) {
  if (none(text)) return;
  if (strip(text)) node.note = strip(text);
  else delete node.note;
}

/* Replace the row's description; an empty one removes it. Past the limit the whole command is refused.

   The limit is the one the view cuts at and the guard enforces on a Write or Edit, so a description set here is never
   one the view would show cut short. */
function detail(node, text) {
  if (none(text)) return;
  const how = detail_over(text);
  if (how) {
    throw new Refused(`That description is ${how}; the limit is ${MAX_DETAIL_LINES} lines and ${MAX_DETAIL_CHARS} characters, which is where the view cuts it. `
      + 'Say what picking the task up needs, not how it got here.');
  }
  if (strip(text)) node.detail = strip(text);
  else delete node.detail;
}

/* Say who a held-up row waits on and, when that is the user, the question they have to answer.

   These are fields rather than words in the note because the list of what waits on the user, across conversations, is
   built from them. So they are checked here, when the row is written.

   A change of state drops both unless the same command gives them again: a row moved on from `waiting` that still said
   it waited on the user would go on asking a question nobody needs answered. Raises Refused before anything is
   written.

   `asked` dates the question and `since` the waiting: a row can wait for days and then be given a new question. */
function hold(node, changed, who, question, now) {
  if (changed) {
    delete node.waitingOn;
    delete node.question;
    delete node.asked;
  }
  if (!none(who)) {
    let w = strip(who);
    if (truthy(WAITING_ON_NONE) && w === WAITING_ON_NONE) w = '';
    if (w && !WAITING_ON.includes(w)) throw new Refused(`--waiting-on is one of ${WAITING_ON.join(', ')}, not ${reprStr(w)}.`);
    if (w) node.waitingOn = w;
    else {
      delete node.waitingOn;
      delete node.question;
      delete node.asked;
    }
  }
  if (!none(question)) {
    const asked = collapse(question);
    if (cpLength(asked) > MAX_QUESTION_CHARS) {
      throw new Refused(`That question is ${cpLength(asked)} characters; keep it to one sentence of at most ${MAX_QUESTION_CHARS} that the user can answer `
        + 'as it stands. Anything longer belongs in --detail.');
    }
    if (questions_in(asked) > 1) {
      throw new Refused(`That has ${questions_in(asked)} question marks; a row carries one question. Keep one here and add a row under `
        + 'this one for each of the others: add waiting TITLE --under ROW --waiting-on user --question TEXT.');
    }
    if (asked && asked !== getd(node, 'question')) {
      node.question = asked;
      node.asked = now;
    } else if (!asked) {
      delete node.question;
      delete node.asked;
    }
  }
  const state = getd(node, 'state', 'todo');
  const on = getd(node, 'waitingOn');
  if (truthy(on) && !HELD_STATES.includes(state)) throw new Refused(`Only a waiting or a discussing row waits on someone, and this one is ${pyStr(state)}.`);
  if (truthy(on) && state === 'discussing' && on !== 'user') {
    throw new Refused('A discussing row waits on nobody but the user, whose word it needs before it can be agreed.');
  }
  if (changed && state === 'waiting' && !truthy(on)) {
    throw new Refused('Say who this row now waits on, with --waiting-on: user (the person in this conversation), build '
      + '(CI or a build), someone (a reviewer or anyone else), session (another conversation) or other. '
      + 'When it is the user, add --question.');
  }
  if (truthy(getd(node, 'question')) && on !== 'user') throw new Refused('A question is what the user has to answer, so it goes with --waiting-on user.');
  if (on === 'user' && !truthy(getd(node, 'question'))) {
    throw new Refused('A row waiting on the user carries what they have to answer: give --question, one sentence they '
      + 'can answer as it stands without reading the conversation.');
  }
}

/* ["row", number] or ["session", key] for an --awaits value, ["", ""] for an empty one, or Refused. */
function target_of(text) {
  const t = strip(truthy(text) ? text : '');
  if (!t) return ['', ''];
  if (match(ROW_NUMBER, t)) return ['row', t];
  const key = conversation_key(t);
  if (!key) {
    throw new Refused('--awaits is a row number of this plan, such as 4 or 2.1, or a conversation\'s key: a Claude Code '
      + `session id, codex:<thread id> or opencode:<session id>. ${reprStr(t)} is neither.`);
  }
  return ['session', key];
}

function awaited(target, title) {
  const [kind, value] = target;
  return kind === 'row' ? `row ${value} "${title}"` : `"${title}" (${value})`;
}

/* Record the row's `awaits` from --awaits and --awaits-title, once hold() has set waitingOn.

   Like waitingOn and the question, `awaits` says why the row is held, so a change of state or of waitingOn drops it
   unless the same command gives --awaits again; --awaits "" removes it. Returns the text to add to the command's
   output, or "". Raises Refused before anything is written. */
function aim(node, plan, path, number, changed, was_on, target, title) {
  if ((changed || getd(node, 'waitingOn') !== was_on) && none(target)) delete node.awaits;
  if (!none(title) && none(target)) throw new Refused(`${AWAITS_TITLE_WORD} needs ${AWAITS_WORD} with a conversation's key.`);
  let said = '';
  if (!none(target)) {
    const [kind, value] = target_of(target);
    if (!kind) delete node.awaits;
    else if (getd(node, 'state') !== 'waiting') {
      throw new Refused(`${AWAITS_WORD} is only for a waiting row, and this one is ${pyStr(getd(node, 'state'))}.`);
    } else if (kind === 'row') {
      if (value === number || number.startsWith(`${value}.`)) {
        throw new Refused(`Row ${number} cannot wait for ${value === number ? 'itself' : `row ${value}, which it is under`}.`);
      }
      const row = find(plan.nodes, value);
      if (row === null) throw new Refused(`${AWAITS_WORD} ${value}: this plan has no such row.`);
      node.awaits = { row: value };
      said = awaited(target_of(value), collapse(pyStr(getd(row, 'title', ''))));
    } else {
      if (value === own_key(path)) throw new Refused("That is this conversation's own key.");
      let named = collapse(truthy(title) ? title : '');
      named = named || conversation_title(value, path);
      if (!named) {
        throw new Refused(`The title of conversation ${value} could not be found: no VS Code window lists it now and no `
          + `title record for it is here. Check the key, and give its title with ${AWAITS_TITLE_WORD}.`);
      }
      if (cpLength(named) > MAX_AWAITS_TITLE) named = `${cpHead(named, MAX_AWAITS_TITLE - 1)}\u2026`;
      node.awaits = { session: value, title: named };
      said = awaited(['session', value], named);
    }
  }
  const got = awaits_of(node);
  if (got && AWAITS_ON[got[0]] !== getd(node, 'waitingOn')) {
    throw new Refused(`${AWAITS_WORD} with ${got[0] === 'row' ? 'a row number' : "a conversation's key"} needs ${WAITING_ON_WORD} ${AWAITS_ON[got[0]]}.`);
  }
  return said;
}

/* `text` with its spaces tidied, or Refused when it is empty or wider than that part's limit. */
function fitted(name, text, one_line) {
  const given = pyStr(truthy(text) ? text : '');
  const t = one_line ? collapse(given) : strip(given);
  if (!t) {
    throw new Refused(`The ${name} is empty. Say what it is; where there is nothing to say, write none (or the word for it in `
      + "the conversation's language).");
  }
  const wide = width(t);
  if (!Object.prototype.hasOwnProperty.call(BRIEF_WIDTH, name)) throw pyError('KeyError', pyRepr(name));
  const limit = BRIEF_WIDTH[name];
  if (wide > limit) {
    throw new Refused(`That ${name} is ${wide} wide; the limit is ${limit}, where a CJK character counts 2 and any other 1. Nothing was `
      + 'written: shorten it to the gist and write it again.');
  }
  return t;
}

/* Write the summary or the status, stamped with the current time. */
function brief(plan, args, now) {
  const kept = isDict(getd(plan, 'brief')) ? plan.brief : {};
  let said;
  if (attr(args, 'action') === 'summary') {
    kept.summary = fitted('summary', attr(args, 'text'), false);
    kept.summaryAt = now;
    said = `summary written (${width(kept.summary)} of ${BRIEF_WIDTH.summary} wide)`;
  } else {
    const status = {};
    for (const part of STATUS_PARTS) status[part] = fitted(part, attr(args, part), true);
    kept.status = status;
    kept.statusAt = now;
    said = 'status written';
  }
  plan.brief = kept;
  return said;
}

// Said, on one line, for a plan or an archive of a later format (plan_common.newer_format), before anything is written.
const NEWER = 'Nothing was written: %s is in format %d, newer than format %d, the one this copy of the work plan plugin '
  + 'writes. A newer version of Agent Tower wrote it, and changing it here would lose what that format holds. '
  + 'Track what is left in your reply until this editor runs that version.';
/* NEWER with its three fields filled in one pass, as % fills them. */
function newer(file, fmt) {
  const values = [file, String(fmt), String(PLAN_FORMAT)];
  return NEWER.replace(/%[sd]/g, () => values.shift());
}

function load(path, may_create) {
  let body;
  try {
    body = readText(path);
  } catch (e) {
    if (!(isOSError(e) && e.code === 'ENOENT')) throw e;
    if (may_create) return { format: PLAN_FORMAT, nodes: [] };
    throw new Refused(`There is no plan at ${path} yet. Adding a row starts one.`);
  }
  let plan;
  try {
    plan = jsonLoads(body);
  } catch (e) {
    if (!isValueError(e)) throw e;
    throw new Refused(`The plan at ${path} does not parse (${e.message}). Fix it by hand rather than through this.`);
  }
  // Before the shape is judged: a later format need not keep this one's rows.
  if (newer_format(plan)) throw new Refused(newer(path, newer_format(plan)));
  if (!isDict(plan) || !Array.isArray(getd(plan, 'nodes'))) throw new Refused(`${path} has no list of rows in it, so it is not a work plan.`);
  return plan;
}

/* Write the whole file and rename it into place, so the tree never reads half of one. */
function save(path, plan) {
  write_atomic(path, `${json_dumps(plan, { ensure_ascii: false, indent: 2 })}\n`);
}

/* The rows moved out of the plan at `path`, by their row numbers. */
function load_archive(path) {
  const file = closed_file(path);
  let kept;
  try {
    kept = jsonLoads(readText(file));
  } catch (e) {
    if (isOSError(e) && e.code === 'ENOENT') return {};
    if (!isValueError(e)) throw e;
    throw new Refused(`The closed rows of this plan at ${file} do not parse (${e.message}). Fix that file by hand rather than through `
      + 'this.');
  }
  if (newer_format(kept)) throw new Refused(newer(file, newer_format(kept)));
  const nodes = isDict(kept) ? getd(kept, 'nodes') : null;
  if (!Array.isArray(nodes)) throw new Refused(`${file} has no list of rows in it.`);
  const out = {};
  for (const n of nodes) if (isDict(n) && typeof getd(n, 'row') === 'string') put(out, n.row, n);
  return out;
}

function save_archive(path, rows) {
  const file = closed_file(path);
  if (!Object.keys(rows).length) {
    try {
      fs.unlinkSync(file);
    } catch (e) {
      if (!(isOSError(e) && e.code === 'ENOENT')) throw e;
    }
    return;
  }
  makedirs(dirname(file), true);
  const keyed = Object.keys(rows).map((k) => [k, k.split('.').map(pyIntStr)]);
  keyed.sort((a, b) => {
    for (let i = 0; i < Math.min(a[1].length, b[1].length); i += 1) if (a[1][i] !== b[1][i]) return a[1][i] < b[1][i] ? -1 : 1;
    return a[1].length - b[1].length;
  });
  const nodes = keyed.map(([k]) => rows[k]);
  write_atomic(file, `${json_dumps({ format: PLAN_FORMAT, nodes }, { ensure_ascii: false, indent: 2 })}\n`);
}

/* Put back every archived row on the way down to row `number`, from the archive `kept()` returns, recording the
   numbers in `back`. */
function bring_back(nodes, number, kept, back) {
  let level = nodes;
  let prefix = '';
  for (const part of String(number).split('.')) {
    if (!isdigit(part) || pyInt(part) < 1 || !Array.isArray(level) || pyInt(part) > level.length) return;
    const num = prefix + part;
    const i = pyInt(part) - 1;
    if (archived(level[i])) {
      const rows = kept();
      const whole = has(rows, num) ? copyDict(rows[num]) : copyDict(level[i]);
      delete whole.row;
      delete whole.archived;
      level[i] = whole;
      back.add(num);
    }
    level = isDict(level[i]) ? getd(level[i], 'children') : null;
    prefix = `${num}.`;
  }
}

/* The newest time a row in `node`'s subtree was closed, in epoch seconds, or null when some row in it is open or
   has no time. Placeholders below it were closed long enough ago to have been moved already. */
function closed_since(node) {
  if (!isDict(node) || !CLOSED_STATES.includes(getd(node, 'state'))) return null;
  let newest = epoch(getd(node, 'closed')) || epoch(getd(node, 'since'));
  if (none(newest)) return null;
  for (const child of children(node)) {
    if (archived(child) || !isDict(child)) continue;
    const at = closed_since(child);
    if (at === null) return null;
    newest = Math.max(newest, at);
  }
  return newest;
}

/* Replace with placeholders the subtrees closed before `before`, recording them in `moved` by row number. */
function move_out(nodes, prefix, before, moved) {
  const list = Array.isArray(nodes) ? nodes : [];
  for (let i = 0; i < list.length; i += 1) {
    const node = list[i];
    if (!isDict(node) || archived(node)) continue;
    const num = prefix + String(i + 1);
    const at = closed_since(node);
    if (at !== null && at < before) {
      const copy = copyDict(node);
      copy.row = num;
      put(moved, num, copy);
      let title = collapse(pyStr(getd(node, 'title', '')));
      if (cpLength(title) > ARCHIVED_TITLE_CHARS) title = `${cpHead(title, ARCHIVED_TITLE_CHARS - 1)}\u2026`;
      list[i] = { title, state: getd(node, 'state'), archived: true };
    } else move_out(getd(node, 'children'), `${num}.`, before, moved);
  }
}

function run(args) {
  const path = abspath(attr(args, 'plan'));
  if (!match_end(PLAN_NAME, basename(path))) throw new Refused(`${path} is not a work plan: a plan is named by its conversation's session id.`);
  if (!settings(dirname(path)).enabled) {
    throw new Refused('Work plans are switched off for this editor (by the agentTower.tokenMode token mode, or by '
      + `${SETTING_PREFIX}.workPlan when that mode is Custom), so nothing reads this file. Track what is left in `
      + 'your reply instead.');
  }
  if (CREATES.includes(attr(args, 'action'))) {
    // The first row of a conversation can come before anything has made the plugin's data directory.
    try {
      makedirs(dirname(path), true);
    } catch (e) {
      if (!isOSError(e)) throw e;
      throw new Refused(`Could not create ${dirname(path)} for the plan (${strerror(e) || e.message}).${refused_write(e)}`);
    }
  }
  const missed = [];
  const errors = [];
  const lock = plan_lock(path, (why) => { missed.push(why); }, (e) => { errors.push(e); });
  const held = lock.__enter__();
  try {
    if (!held && missed.length) {
      throw new Refused(`Nothing was written, because the plan's lock could not be taken: ${missed[0]}. Run the same command `
        + `again.${errors.length ? refused_write(errors[0]) : ''}`);
    }
    return change(path, args);
  } finally {
    lock.__exit__();
  }
}

// The actions that may start a plan file that is not there yet.
const CREATES = ['add', 'summary', 'status'];

function change(path, args) {
  const plan = load(path, CREATES.includes(attr(args, 'action')));
  // Read only when a placeholder is put back or rows are moved out, which most changes do neither of. The archive's
  // two functions are looked up on the module when called, so that a check can count or replace them.
  let loaded = null;
  const kept = () => {
    if (loaded === null) loaded = M.load_archive(path);
    return loaded;
  };
  const back = new Set();
  for (const number of [attr(args, 'row'), attr(args, 'under')]) {
    if (truthy(number)) bring_back(plan.nodes, number, kept, back);
  }
  const told = {};
  let said = edit(plan, args, told);
  const moved = {};
  move_out(plan.nodes, '', Date.now() / 1000 - ARCHIVE_AFTER, moved);
  if (Object.keys(moved).length) M.save_archive(path, merged(kept(), moved));
  save(path, plan);
  // Only rows put back and still in the plan have to leave the archive.
  if ([...back].some((k) => !has(moved, k))) {
    const left = {};
    for (const k of Object.keys(kept())) if (!back.has(k)) put(left, k, kept()[k]);
    M.save_archive(path, merged(left, moved));
  }
  if (strip(truthy(attr(args, 'waiting_on')) ? attr(args, 'waiting_on') : '') === 'session' || told.session) {
    said += `. ${SESSION_HINT}`;
    if (!told.named) said += ` ${AWAITS_HINT}`;
  }
  return said;
}

// Said after a row is put on "session" without --awaits. The row command cannot tell which conversation it is; the agent
// usually can.
const AWAITS_HINT = `When you know which conversation it waits for, name it with ${AWAITS_WORD} and its key, so that the row shows it; `
  + 'do not guess a key.';

/* Make the change `args` asks for. `told` gets "session", whether this command named the conversation the row
   waits for, and "named", whether the row has an `awaits` afterwards. */
function edit(plan, args, told) {
  const now = now_stamp();
  const action = attr(args, 'action');
  let said;
  if (action === 'summary' || action === 'status') said = brief(plan, args, now);
  else if (action === 'set') {
    const target = attr(args, 'awaits');
    const title = attr(args, 'awaits_title');
    const row = attr(args, 'row');
    const state = attr(args, 'state');
    const det = attr(args, 'detail');
    if (none(state) && none(attr(args, 'note')) && none(det) && none(attr(args, 'waiting_on')) && none(attr(args, 'question'))
        && none(target) && none(title)) {
      throw new Refused('Nothing to change: give a state, --note, --detail, --waiting-on, --question or --awaits.');
    }
    const node = find(plan.nodes, row);
    if (node === null) throw new Refused(`There is no row ${pyStr(row)} in this plan.`);
    const was = getd(node, 'state', 'todo');
    detail(node, det);
    // The state a row is already in is not entered again: `since` says how long it has been in it, and a command
    // that only rewrites the description must not restart that clock.
    const changed = !none(state) && state !== was;
    if (changed) {
      enter(node, state, now);
      said = `row ${pyStr(row)}: ${pyStr(was)} -> ${pyStr(state)}`;
    } else said = `row ${pyStr(row)}: still ${pyStr(was)}`;
    const was_on = getd(node, 'waitingOn');
    hold(node, changed, who_of(attr(args, 'waiting_on'), target), attr(args, 'question'), now);
    if (truthy(getd(node, 'waitingOn'))) said += `, on ${pyStr(node.waitingOn)}`;
    const aimed = aim(node, plan, path_of(args), row, changed, was_on, target, title);
    if (aimed) said += `, awaits ${aimed}`;
    Object.assign(told, { session: Boolean(aimed) && getd(node, 'waitingOn') === 'session', named: awaits_of(node) !== null });
    note(node, attr(args, 'note'));
    if (!none(det)) said += `, description ${strip(det) ? 'set' : 'removed'}`;
  } else {
    const title = strip(attr(args, 'title'));
    if (!title) throw new Refused('A row needs a title.');
    const under = attr(args, 'under');
    let siblings;
    let prefix;
    if (truthy(under)) {
      const parent = find(plan.nodes, under);
      if (parent === null) throw new Refused(`There is no row ${pyStr(under)} to add this under.`);
      if (!Array.isArray(getd(parent, 'children'))) parent.children = [];
      siblings = parent.children;
      prefix = `${under}.`;
    } else {
      siblings = plan.nodes;
      prefix = '';
    }
    const state = attr(args, 'state');
    const node = { title, state };
    note(node, attr(args, 'note'));
    node.opened = now;
    enter(node, state, now);
    const target = attr(args, 'awaits');
    hold(node, true, who_of(attr(args, 'waiting_on'), target), attr(args, 'question'), now);
    const number = `${prefix}${siblings.length + 1}`;
    const aimed = aim(node, plan, path_of(args), number, true, null, target, attr(args, 'awaits_title'));
    node.children = [];
    siblings.push(node);
    said = `row ${number} added: ${pyStr(state)}`;
    if (truthy(getd(node, 'waitingOn'))) said += `, on ${pyStr(node.waitingOn)}`;
    if (aimed) said += `, awaits ${aimed}`;
    Object.assign(told, { session: Boolean(aimed) && getd(node, 'waitingOn') === 'session', named: awaits_of(node) !== null });
  }
  return said;
}

function who_of(given, target) {
  if (!none(given) || !strip(truthy(target) ? target : '')) return given;
  let kind;
  try {
    [kind] = target_of(target);
  } catch (e) {
    if (e instanceof Refused) return given;
    throw e;
  }
  return Object.prototype.hasOwnProperty.call(AWAITS_ON, kind) ? AWAITS_ON[kind] : given;
}

function path_of(args) {
  return abspath(attr(args, 'plan'));
}

function awaits_args(parser) {
  parser.add_argument('--awaits', { metavar: 'KEY|ROW', help: 'for a waiting row, another conversation\'s key '
    + '(--waiting-on session) or another row\'s number (--waiting-on other); an empty one removes it' });
  parser.add_argument('--awaits-title', { metavar: 'TEXT', help: 'with --awaits KEY: that conversation\'s title, when no '
    + 'window lists it' });
}

const DEFAULT_IO = {
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

function main(argv = process.argv.slice(2), io = DEFAULT_IO) {
  const parser = new ArgumentParser({ prog: 'plan-row.js', description: 'Change the state of one row of a work plan, '
    + 'or add a row. The times are read from the clock.', io });
  parser.add_argument('plan', { help: 'the plan file, as given at the top of the injected block' });
  const actions = parser.add_subparsers({ dest: 'action' });
  actions.required = true;
  const changing = actions.add_parser('set', { help: 'put a row in a state, or change its note or description' });
  changing.add_argument('row', { help: 'the number shown in front of the row, such as 3 or 2.1' });
  changing.add_argument('state', { nargs: '?', choices: STATES, help: 'leave it out to keep the state the row is in' });
  changing.add_argument('--note', { help: "replace the row's note; an empty one removes it" });
  changing.add_argument('--detail', { help: "replace the row's description; an empty one removes it" });
  changing.add_argument('--waiting-on', { metavar: 'WHO', help: `who a waiting row waits on: ${WAITING_ON.join(', ')}; an empty one`
    + `${truthy(WAITING_ON_NONE) ? ` or ${WAITING_ON_NONE}` : ''} removes it` });
  changing.add_argument('--question', { help: 'with --waiting-on user: the one question the user has to answer' });
  awaits_args(changing);
  const add = actions.add_parser('add', { help: 'add a row, at the end of the plan or under another row' });
  add.add_argument('state', { choices: STATES });
  add.add_argument('title');
  add.add_argument('--under', { metavar: 'ROW', help: 'the row to add it under' });
  add.add_argument('--note');
  add.add_argument('--waiting-on', { metavar: 'WHO', help: `who a waiting row waits on: ${WAITING_ON.join(', ')}` });
  add.add_argument('--question', { help: 'with --waiting-on user: the one question the user has to answer' });
  awaits_args(add);
  const summary = actions.add_parser('summary', { help: "write the conversation's summary: what it is for, the stage it has "
    + `reached, and the decisions later work must not forget (at most ${BRIEF_WIDTH.summary} wide)` });
  summary.add_argument('text');
  const status = actions.add_parser('status', { help: 'write where the conversation stands now, in three parts' });
  const says = ['what you are doing', 'the latest progress', 'who it waits on, or the next step'];
  STATUS_PARTS.forEach((part, i) => {
    status.add_argument(`--${part}`, { required: true, help: `${says[i]} (at most ${BRIEF_WIDTH[part]} wide)` });
  });
  const args = parser.parse_args(argv);
  try {
    io.out(`${run(args)}\n`);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    io.err(`${e.message}\n`);
    return 1;
  }
  return 0;
}

Object.assign(module.exports, {
  WAITING_ON_NONE, Refused, find, enter, note, detail, hold, target_of, awaited, aim, fitted, brief, NEWER, load, save,
  load_archive, save_archive, bring_back, closed_since, move_out, run, CREATES, change, AWAITS_HINT, edit, who_of, path_of,
  awaits_args, main,
});

if (require.main === module) run_cli(main);
