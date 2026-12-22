// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/pycompat.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * What the plugin's Node scripts share so that each one behaves as the Python script of the same name did: the same
 * bytes in the files they write, the same words on their output, the same exit status.
 *
 * Every script <name>.js stands beside <name>.py, takes over its names unchanged (snake_case functions, UPPER_CASE
 * constants) and runs only on Node's own modules. Its rules:
 *   - A Python keyword argument is a key of an options object given last, under the same name:
 *     request_message(kind, session, to=x, via="tool") is request_message(kind, session, { to: x, via: 'tool' }).
 *     kw() below makes such a function of one that takes its parameters in order, binding a call as Python binds it
 *     (bind()).
 *   - Everything is synchronous, as it is in Python: files with fs.*Sync, waits with sleep() below.
 *   - A script exports main(argv, io) and leaves the process alone: it writes with io.out() and io.err(), reads its
 *     input with io.stdin(), its environment with io.env, and returns its exit status (sys.exit(n) is
 *     throw new SystemExit(n)). Its last line, `if (require.main === module) run_cli(main);`, runs it as a program only
 *     when it is started as one. So one process can run several scripts in turn, as OpenCode's hook runner does, and a
 *     check can run one without spawning.
 *   - A module that raised an exception class of its own exports a class extending Error under the same name.
 *   - A compiled pattern is a RegExp with the same source, with named groups written (?<name>...); match(),
 *     fullmatch() and search() below give re's three ways of applying it. Python's $ also matches before a final
 *     newline and JavaScript's does not; a pattern that relies on that says so where it is written.
 *   - Paths are put together with os_path below (posixpath's, or ntpath's on Windows), not with Node's path module,
 *     which changes the separators and resolves "..". An error of Node's fs is worded as Python's OSError by
 *     oserror() below, which on Windows is "[WinError n] ..." for the os functions Python ran through Windows itself;
 *     where Python names the file, the fs call's error carries the path as the caller gave it (given_paths()). os_path
 *     also tells whether a path exists, is a folder or is a link (exists, isdir, islink) and normalises one (normpath);
 *     os.fspath(), os.makedirs() and os.path.expanduser('~') are fspath(), makedirs() and home().
 *   - JSON goes out through json_dumps() below, never JSON.stringify, so that a file written by the Node script has the
 *     bytes the Python one wrote. JavaScript has one number type, so a value Python kept as a float is given as
 *     py_float(n) wherever it can be whole (json_dumps writes py_float(2) as 2.0, as Python wrote 2.0). An object whose
 *     keys look like integers is ordered differently by JavaScript (integer keys first, in order); the plugin's files
 *     have none.
 *   - What Python makes of a value is written once below, and a module takes it from here rather than writing its own:
 *     isinstance(v, dict) (is_dict, or the looser is_object some modules use) and isinstance(v, int) (is_int), bool(v)
 *     (truthy), the number Python compares a value as (numeric), the type name Python's messages give (type_name), an
 *     exception of one of Python's classes (py_error); a str's white space and digits as Python reads them (SPACE,
 *     is_space, strip, str_split, isdigit), its length and head in code points (cp_length, cp_head), and hex; repr()
 *     and str() of a str (repr_str), of a float (float_repr) and of any value json.load gives (py_repr, py_str). A
 *     module that keeps one of its own says beside it how it differs.
 */
const fs = require('fs');
const os = require('os');

/* The exit status a script asks for, as Python's sys.exit(code). */
class SystemExit extends Error {
  constructor(code = 0) {
    super(`exit ${code}`);
    this.name = 'SystemExit';
    this.code = code === null || code === undefined ? 0 : code;
  }
}

/* What json.dumps writes for a string: \", \\, \n, \r, \t, \b, \f and other controls as \u00xx, and with
   ensure_ascii every character past U+007F as \uxxxx (a pair of them past U+FFFF). */
function quote(s, ensureAscii) {
  let out = '"';
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const ch = s[i];
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (ch === '\b') out += '\\b';
    else if (ch === '\f') out += '\\f';
    else if (c < 0x20 || (ensureAscii && c > 0x7e)) out += `\\u${c.toString(16).padStart(4, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

/* A number Python kept as a float: json_dumps writes it as Python's repr of a float does, 2.0 rather than 2. */
class PyFloat {
  constructor(value) { this.value = Number(value); }
  valueOf() { return this.value; }
}
const py_float = (value) => new PyFloat(value);

/* ── A value as Python reads it ──
   What json.load gives is a dict (a plain object), a list, a str, an int or a float (a number, or a PyFloat), True or
   False, or None (null, which undefined stands for too). */

/* isinstance(v, dict): a plain object, or one made with no prototype. */
const is_dict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* The looser test some modules take for isinstance(v, dict): any object but a list, so a PyFloat, a Set or an Error
   as well. For what JSON.parse gives it is is_dict. */
const is_object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* bool(v): None, False, 0, '' and an empty list or dict are false, NaN is true; any other object is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (is_dict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* type(v).__name__, as Python's messages name it: NoneType, str, bool, int, float, list, dict, and function for a
   function; any other object is a dict, and any other value is named by its typeof (bigint, symbol). */
function type_name(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'function') return 'function';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

/* An exception of Python's class `name` (ValueError, AttributeError, ...): an Error with that name. */
function py_error(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* isinstance(v, int): a whole number, or a bool, which Python's int includes. */
const is_int = (v) => typeof v === 'boolean' || (typeof v === 'number' && Number.isInteger(v));

/* The number Python compares `v` as (a bool as 0 or 1, a PyFloat as its value), or null for anything else. */
function numeric(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  if (v instanceof PyFloat) return v.value;
  return null;
}

/* ── A call with keyword arguments ── */

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound as Python binds them: in order, then by name from a last options object, a plain object with at least one key
   and every key a parameter name. A parameter not given is undefined, so that its default applies; a call that fits
   none raises the TypeError Python raised for it. With `tail`, a last plain object is taken for the options only while
   fewer than `required` arguments come before it, so that a dict given for the last parameter stays one. */
function bind(fn, names, required, given, tail = false) {
  const args = [...given];
  const last = args[args.length - 1];
  let named = {};
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype
    && (!tail || args.length < required)) {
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

/* `impl` taking its parameters `names` in order or by name, as bind() binds them, under Python's name `name`. */
function kw(names, required, impl, name = impl.name) {
  const fn = (...given) => impl(...bind(name, names, required, given));
  Object.defineProperty(fn, 'name', { value: name });
  return fn;
}

/* Python's repr of float `n`: the shortest form that reads back as `n`, with ".0" on a whole one and Python's exponent
   (1e-07, 1e+16) past the range Python writes in full. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'NaN';
  if (n === Infinity) return 'Infinity';
  if (n === -Infinity) return '-Infinity';
  if (n === 0) return Object.is(n, -0) ? '-0.0' : '0.0';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
}

/* repr(n) and str(n) of float `n`: floatRepr's form, with nan, inf and -inf where JSON writes NaN and Infinity. */
function float_repr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  return floatRepr(n);
}

/* What Python wrote for number `n`: an int when it is whole and short of 1e16, else its float repr. */
function number(n) {
  if (Number.isInteger(n) && Math.abs(n) < 1e16) return String(n);
  if (Number.isInteger(n)) return floatRepr(n).replace(/\.0$/, '');
  return floatRepr(n);
}

/**
 * json.dumps(value, indent=, ensure_ascii=, separators=, sort_keys=): the same text. `indent` is a number of spaces or
 * a string; `separators` [item, key] defaults as in Python: [', ', ': '] without an indent and [',', ': '] with one.
 */
function json_dumps(value, { indent = null, ensure_ascii = true, separators = null, sort_keys = false } = {}) {
  const pad = indent === null || indent === undefined ? null : typeof indent === 'number' ? ' '.repeat(indent) : String(indent);
  const [itemSep, keySep] = separators || (pad === null ? [', ', ': '] : [',', ': ']);
  const walk = (v, depth) => {
    if (v === null || v === undefined) return 'null';
    if (v === true) return 'true';
    if (v === false) return 'false';
    if (typeof v === 'number') return number(v);
    if (v instanceof PyFloat) return floatRepr(v.value);
    if (typeof v === 'string') return quote(v, ensure_ascii);
    if (typeof v.toJSON === 'function') return walk(v.toJSON(), depth);
    const open = pad === null ? '' : `\n${pad.repeat(depth + 1)}`;
    const close = pad === null ? '' : `\n${pad.repeat(depth)}`;
    const sep = pad === null ? itemSep : `${itemSep}${open}`;
    if (Array.isArray(v)) {
      if (!v.length) return '[]';
      return `[${open}${v.map((x) => walk(x, depth + 1)).join(sep)}${close}]`;
    }
    let keys = Object.keys(v).filter((k) => v[k] !== undefined);
    if (sort_keys) keys = keys.sort();
    if (!keys.length) return '{}';
    return `{${open}${keys.map((k) => `${quote(k, ensure_ascii)}${keySep}${walk(v[k], depth + 1)}`).join(sep)}${close}}`;
  };
  return walk(value, 0);
}

/* json.loads(text). */
const json_loads = (text) => JSON.parse(String(text));

const anchored = new Map();
/* `re` anchored as `kind` asks ('start', 'full' or 'any'), kept for the next call. */
function variant(re, kind) {
  const key = `${kind}\u0000${re.flags}\u0000${re.source}`;
  let got = anchored.get(key);
  if (!got) {
    const src = kind === 'full' ? `^(?:${re.source})$` : kind === 'start' ? `^(?:${re.source})` : re.source;
    got = new RegExp(src, re.flags.replace(/[gym]/g, ''));
    anchored.set(key, got);
  }
  return got;
}
/* re.match(pattern, text): a match at the start of `text`, or null. */
const match = (re, text) => variant(re, 'start').exec(String(text));
/* re.fullmatch(pattern, text): a match of the whole of `text`, or null. */
const fullmatch = (re, text) => variant(re, 'full').exec(String(text));
/* re.search(pattern, text): the first match anywhere in `text`, or null. */
const search = (re, text) => variant(re, 'any').exec(String(text));

/* shlex.quote(s). */
function shlex_quote(s) {
  const t = String(s);
  if (!t) return "''";
  if (!/[^\w@%+=:,./-]/.test(t)) return t;
  return `'${t.replace(/'/g, "'\"'\"'")}'`;
}

/* ── Text as Python reads it ──
   A str is a run of code points where a JavaScript string is one of UTF-16 units, so lengths and slices below count
   code points. */

/* The characters str.isspace() is true of, which str.strip() and str.split() take away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
/* c.isspace() of a single character `c`. */
const is_space = (c) => c.length === 1 && SPACE.includes(c);

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && is_space(s[i])) i += 1;
  while (j > i && is_space(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* s.split(): the words between runs of white space. */
function str_split(s) {
  const out = [];
  let word = '';
  for (const c of s) {
    if (is_space(c)) {
      if (word) out.push(word);
      word = '';
    } else word += c;
  }
  if (word) out.push(word);
  return out;
}

/* len(s), in code points. */
function cp_length(s) {
  let n = 0;
  for (const _ of s) n += 1; // eslint-disable-line no-unused-vars
  return n;
}

/* s[:n], in code points; a negative `n` counts from the end. */
const cp_head = (s, n) => (s.length <= n ? s : [...s].slice(0, n).join(''));

/* The characters str.isdigit() takes as digits besides the decimal ones: those of Numeric_Type=Digit. */
const DIGIT_TYPE = '\u00b2\u00b3\u00b9\u1369-\u1371\u19da\u2070\u2074-\u2079\u2080-\u2089\u2460-\u2468\u2474-\u247c\u2488-\u2490'
  + '\u24ea\u24f5-\u24fd\u24ff\u2776-\u277e\u2780-\u2788\u278a-\u2792\u{10a40}-\u{10a43}\u{10e60}-\u{10e68}\u{11052}-\u{1105a}'
  + '\u{1f100}-\u{1f10a}';
const DIGITS = new RegExp(`^[\\p{Nd}${DIGIT_TYPE}]+$`, 'u');
/* s.isdigit(). */
const isdigit = (s) => DIGITS.test(s);

/* Number `n` in hexadecimal, padded with zeros to `width` digits. */
const hex = (n, width) => n.toString(16).padStart(width, '0');
/* The characters str.isprintable() refuses, which repr() writes as escapes. */
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
/* repr(s) of a str: in single quotes, or double ones when it holds a single quote and no double one; a backslash, the
   quote, \t, \n, \r and what is not printable escaped. */
function repr_str(s) {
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

/* repr(v) of a value json.load can give: None, True and False, a str as repr_str writes it, an int in full, a float
   (a PyFloat, or a number with a fraction) as float_repr writes it, and a list and a dict as Python writes them.
   Anything else is written as String() writes it. */
function py_repr(v) {
  if (typeof v === 'string') return repr_str(v);
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v instanceof PyFloat) return float_repr(v.value);
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return float_repr(v);
    return Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString();
  }
  if (Array.isArray(v)) return `[${v.map(py_repr).join(', ')}]`;
  if (is_dict(v)) return `{${Object.keys(v).map((k) => `${repr_str(k)}: ${py_repr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str(v) of such a value: a str as it is, anything else as py_repr() writes it. */
const py_str = (v) => (typeof v === 'string' ? v : py_repr(v));

/* ── os.path: posixpath, or ntpath on Windows ──
   Each function takes and gives strings as Python's does, putting paths together as given, without the clean-up of
   Node's path module (no .. resolved, no separator changed). isabs() is ntpath's before Python 3.13 there, which took a
   path that starts at a root with no drive (\x) as absolute. */
const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

/* os.path.splitdrive(p): [drive, rest]; on Windows the drive is a letter and a colon or a UNC \\server\share. */
function splitdrive(p) {
  if (!WINDOWS) return ['', p];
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

/* os.path.join(a, *parts): a separator (/ or \ on Windows) added only where the path so far does not end in one, and a
   part that starts at the root (on Windows, or names another drive) taking the place of what is before it. */
function join(a, ...parts) {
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

/* os.path.split(p): [head, tail], tail what follows the last separator, head before it without the separators that
   end it (unless it is all separators). */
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

/* os.path.isabs(p). */
function isabs(p) {
  if (!WINDOWS) return p.startsWith('/');
  if (p.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(p)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
}

/* os.path.normpath(p): "." and empty parts dropped and ".." taken back where it can be; on Windows with \ for the
   separators, and a \\.\ or \\?\ path left as it is. */
function normpath(p) {
  if (!WINDOWS) {
    if (!p) return '.';
    let initial = p.startsWith('/') ? 1 : 0;
    if (initial && p.startsWith('//') && !p.startsWith('///')) initial = 2;
    const comps = [];
    for (const comp of p.split('/')) {
      if (comp === '' || comp === '.') continue;
      if (comp !== '..' || (!initial && !comps.length) || (comps.length && comps[comps.length - 1] === '..')) comps.push(comp);
      else if (comps.length) comps.pop();
    }
    return ('/'.repeat(initial) + comps.join('/')) || '.';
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

/* os.path.exists(p), os.path.isdir(p) and os.path.islink(p): false, as Python's, where the file system cannot tell. */
const exists = (p) => statOf(p) !== null;
const isdir = (p) => { const st = statOf(p); return Boolean(st && st.isDirectory()); };
function islink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch (_) { return false; }
}

const os_path = { sep: WINDOWS ? '\\' : '/', splitdrive, join, split, dirname, basename, isabs, normpath, exists, isdir,
  islink };

/* os.fspath(v) for a str: `v`, or the TypeError Python raises for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${type_name(v)}`);
}

/* os.path.expanduser('~'). On POSIX: HOME without its trailing slashes ('/' when nothing is left), else the home folder
   of the user's password entry, else '~'. On Windows: USERPROFILE, else HOMEDRIVE joined with HOMEPATH, else '~'. */
function home() {
  const env = process.env;
  if (WINDOWS) {
    if ('USERPROFILE' in env) return env.USERPROFILE;
    if (!('HOMEPATH' in env)) return '~';
    return join('HOMEDRIVE' in env ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let userhome;
  if ('HOME' in env) userhome = env.HOME;
  else {
    try { userhome = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return userhome.replace(/\/+$/, '') || '/';
}

/* os.makedirs(name, exist_ok=exist_ok): each missing folder made in turn, the error the first one that fails raised,
   named as the caller wrote the path (given_paths()); with `exist_ok` a folder already there is no error. */
function makedirs(name, exist_ok = false) {
  let [head, tail] = split(fspath(name));
  if (!tail) [head, tail] = split(head);
  if (head && tail && !exists(head)) {
    try {
      makedirs(head, exist_ok);
    } catch (e) {
      if (!(is_os_error(e) && e.code === 'EEXIST')) throw e;
    }
    if (tail === '.') return;
  }
  try {
    fs.mkdirSync(name);
  } catch (e) {
    if (!exist_ok || !isdir(name)) throw given_paths(e, name);
  }
}

/* ── OSError ──
   An error of one of Node's fs calls (its code, errno, syscall, path and dest) as the OSError Python raised for the same
   failure. On Linux and macOS that is "[Errno n] <the C library's words>: '<file>'". On Windows it depends on the call
   Python made: open() and os.open() go through the C library and say "[Errno n] ..." with its words; the os functions
   that call Windows itself (mkdir, replace, rename, remove, rmdir, listdir, scandir, stat, utime, chmod, readlink, kill)
   say "[WinError n] <Windows' words>: '<file>'", with errno the C library's number Python maps that code to. Node gives
   the code libuv maps Windows' to, which tells fewer apart (a missing file and a missing folder on its way are both
   ENOENT), so the rest is read from the file system as Python found it. The file is named as the caller gave it: Node
   names it on Windows with its separators turned (given_paths() below keeps the caller's). */

/* The C library's words for an error code, which Python gives as OSError.strerror. */
const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', ESRCH: 'No such process',
  EINTR: 'Interrupted system call', EIO: 'Input/output error', ENXIO: 'No such device or address',
  EBADF: 'Bad file descriptor', EAGAIN: 'Resource temporarily unavailable', ENOMEM: 'Cannot allocate memory',
  EACCES: 'Permission denied', EFAULT: 'Bad address', EBUSY: 'Device or resource busy', EEXIST: 'File exists',
  EXDEV: 'Invalid cross-device link', ENODEV: 'No such device', ENOTDIR: 'Not a directory', EISDIR: 'Is a directory',
  EINVAL: 'Invalid argument', ENFILE: 'Too many open files in system', EMFILE: 'Too many open files',
  ETXTBSY: 'Text file busy', EFBIG: 'File too large', ENOSPC: 'No space left on device', EROFS: 'Read-only file system',
  EMLINK: 'Too many links', EPIPE: 'Broken pipe', ENAMETOOLONG: 'File name too long', ENOTEMPTY: 'Directory not empty',
  ELOOP: 'Too many levels of symbolic links', EOVERFLOW: 'Value too large for defined data type',
  ESTALE: 'Stale file handle', EDQUOT: 'Disk quota exceeded', ENOTSUP: 'Operation not supported',
  EOPNOTSUPP: 'Operation not supported',
};
/* Where macOS's C library words them differently. */
const STRERROR_DARWIN = {
  ENXIO: 'Device not configured', EBUSY: 'Resource busy', EXDEV: 'Cross-device link',
  ENODEV: 'Operation not supported by device', EOVERFLOW: 'Value too large to be stored in data type',
  ESTALE: 'Stale NFS file handle', EDQUOT: 'Disc quota exceeded', EOPNOTSUPP: 'Operation not supported on socket',
};
/* Where the Windows C library words them differently. */
const STRERROR_WINDOWS = {
  EINTR: 'Interrupted function call', ENOMEM: 'Not enough space', EBUSY: 'Resource device', EXDEV: 'Improper link',
  ENAMETOOLONG: 'Filename too long', E2BIG: 'Arg list too long', ENOTTY: 'Inappropriate I/O control operation',
  ESPIPE: 'Invalid seek', EDEADLK: 'Resource deadlock avoided', ENOLCK: 'No locks available',
  ENOSYS: 'Function not implemented', EILSEQ: 'Illegal byte sequence',
};
/* Windows' words for its error codes, as Python gives them without the final period. */
const WINERROR_WORDS = {
  2: 'The system cannot find the file specified', 3: 'The system cannot find the path specified',
  5: 'Access is denied', 32: 'The process cannot access the file because it is being used by another process',
  87: 'The parameter is incorrect', 123: 'The filename, directory name, or volume label syntax is incorrect',
  145: 'The directory is not empty', 183: 'Cannot create a file when that file already exists',
  206: 'The filename or extension is too long', 267: 'The directory name is invalid',
  4390: 'The file or directory is not a reparse point',
};
/* The C library's code Python takes each of those Windows codes as. */
const WINERROR_CODES = {
  2: 'ENOENT', 3: 'ENOENT', 5: 'EACCES', 32: 'EACCES', 87: 'EINVAL', 123: 'EINVAL', 145: 'ENOTEMPTY', 183: 'EEXIST',
  206: 'ENOENT', 267: 'ENOTDIR', 4390: 'EINVAL',
};
/* The subclass of OSError Python raises for an error code. */
const OS_CLASSES = {
  EAGAIN: 'BlockingIOError', EALREADY: 'BlockingIOError', EWOULDBLOCK: 'BlockingIOError', EINPROGRESS: 'BlockingIOError',
  ECHILD: 'ChildProcessError', EPIPE: 'BrokenPipeError', ESHUTDOWN: 'BrokenPipeError',
  ECONNABORTED: 'ConnectionAbortedError', ECONNREFUSED: 'ConnectionRefusedError', ECONNRESET: 'ConnectionResetError',
  EEXIST: 'FileExistsError', ENOENT: 'FileNotFoundError', EISDIR: 'IsADirectoryError', ENOTDIR: 'NotADirectoryError',
  EINTR: 'InterruptedError', EACCES: 'PermissionError', EPERM: 'PermissionError', ESRCH: 'ProcessLookupError',
  ETIMEDOUT: 'TimeoutError',
};
/* Node's calls that go through the C library on Windows as Python's open() and os.open() do. */
const CRT_CALLS = ['open', 'read', 'write', 'close', 'fstat', 'fsync', 'fdatasync', 'ftruncate'];

/* An error of the system as Python words it: `name` the subclass of OSError (FileNotFoundError, PermissionError, ...),
   `errno` and `strerror`, `filename` and `filename2` the paths, `winerror` Windows' code where Python gave one, and the
   message str() gives: "[Errno 2] No such file or directory: 'path'", "[WinError 3] ...: 'a' -> 'b'". `code` is the
   C library's name for errno. */
class OSError extends Error {
  constructor(code, errno, strerror, filename = null, filename2 = null, winerror = null) {
    let text = winerror === null ? `[Errno ${errno}] ${strerror}` : `[WinError ${winerror}] ${strerror}`;
    if (filename !== null && filename2 !== null) text += `: ${repr_str(filename)} -> ${repr_str(filename2)}`;
    else if (filename !== null) text += `: ${repr_str(filename)}`;
    super(text);
    this.name = OS_CLASSES[code] || 'OSError';
    this.code = code;
    this.errno = errno;
    this.strerror = strerror;
    this.filename = filename;
    this.filename2 = filename2;
    this.winerror = winerror;
  }
}

/* Whether `e` is an error of the system: one of Node's (its code and errno) or an OSError. */
const is_os_error = (e) => e instanceof OSError || (!!e && typeof e.code === 'string' && typeof e.errno === 'number'
  && Object.prototype.hasOwnProperty.call(os.constants.errno, e.code));

/* `e`, an error of Node's fs, with the paths its call was given as the caller wrote them, which Python names; `e`. */
function given_paths(e, filename, filename2 = null) {
  if (e && typeof e === 'object' && typeof e.code === 'string') {
    e.path = filename;
    if (filename2 !== null) e.dest = filename2;
  }
  return e;
}

function statOf(p) {
  try { return fs.statSync(p); } catch (_) { return null; }
}
/* Whether the folder that holds `p` is there: Windows says a missing file was not found (2) only then, and that its
   path was not found (3) otherwise. */
const folderThere = (p) => { const st = statOf(dirname(p) || '.'); return Boolean(st && st.isDirectory()); };

/* The Windows code Python met where Node's call `syscall` failed with `code` on `file` (and `other`), or null when
   Python's call went through the C library or the code is not one this knows. */
function winerror(code, syscall, file, other) {
  if (CRT_CALLS.includes(syscall)) return null;
  const isFile = (p) => { const st = typeof p === 'string' ? statOf(p) : null; return Boolean(st && !st.isDirectory()); };
  switch (code) {
    case 'ENOENT':
      if (typeof file !== 'string' || ['mkdir', 'scandir', 'opendir'].includes(syscall)) return 3;
      if (syscall === 'rmdir' && isFile(file)) return 267;
      if (syscall === 'rename' && statOf(file) && typeof other === 'string') return 3;
      return folderThere(file) ? 2 : 3;
    case 'EEXIST': return 183;
    case 'EPERM': case 'EACCES': return 5;
    case 'EBUSY': return 32;
    case 'ENOTEMPTY': return 145;
    // Node's mkdir with { recursive } meets a file on the way; Python's makedirs makes each folder in turn.
    case 'ENOTDIR': return syscall === 'mkdir' ? 3 : 267;
    case 'ENAMETOOLONG': return 206;
    case 'ESRCH': return 87;
    case 'EINVAL': return syscall === 'mkdir' ? 123 : syscall === 'readlink' ? 4390 : 87;
    default: return null;
  }
}

/* The OSError Python raised for `e`, an error of one of Node's fs calls (anything else is given back as it is), named
   with the paths given_paths() kept, else Node's. */
function oserror(e) {
  if (e instanceof OSError || !is_os_error(e)) return e;
  const file = typeof e.path === 'string' ? e.path : null;
  const other = typeof e.dest === 'string' ? e.dest : null;
  let out;
  const win = WINDOWS ? winerror(e.code, e.syscall, file, other) : null;
  if (win !== null) {
    const code = WINERROR_CODES[win];
    out = new OSError(code, os.constants.errno[code], WINERROR_WORDS[win], file, other, win);
  } else {
    let code = e.code;
    if (WINDOWS) {
      // The C library on Windows opens no folder and says so as access denied, also where a file is to be made in
      // its place (Node opens one for reading and fails to read it); a write refused is access denied there too.
      const st = file !== null ? statOf(file) : null;
      if (code === 'EISDIR' || code === 'EPERM' || (code === 'EEXIST' && st && st.isDirectory())) code = 'EACCES';
    }
    const said = /^[A-Z0-9_]+: ([^,]*)/.exec(String(e.message));
    const words = (process.platform === 'darwin' && STRERROR_DARWIN[code]) || (WINDOWS && STRERROR_WINDOWS[code])
      || STRERROR[code] || (said ? said[1].charAt(0).toUpperCase() + said[1].slice(1) : code);
    out = new OSError(code, os.constants.errno[code], words, file, other);
  }
  out.syscall = e.syscall;
  return out;
}

/**
 * datetime.isoformat() of the moment `ms` (milliseconds since the epoch), in UTC with "+00:00" as Python writes it.
 * `timespec` as Python's: 'seconds', 'minutes', 'milliseconds' or 'microseconds' (the microseconds are the
 * milliseconds and three zeros: JavaScript's clock has no finer reading).
 */
function isoformat(ms, { timespec = 'seconds' } = {}) {
  const d = new Date(ms);
  const two = (n) => String(n).padStart(2, '0');
  const day = `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
  let time = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  if (timespec !== 'minutes') time += `:${two(d.getUTCSeconds())}`;
  if (timespec === 'milliseconds') time += `.${String(d.getUTCMilliseconds()).padStart(3, '0')}`;
  if (timespec === 'microseconds') time += `.${String(d.getUTCMilliseconds()).padStart(3, '0')}000`;
  return `${day}T${time}+00:00`;
}

/* time.sleep(seconds), blocking as Python's does. */
function sleep(seconds) {
  const ms = Math.max(0, Number(seconds) * 1000);
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/* The whole of this process's standard input, read once; '' when there is none to read. */
let stdinText = null;
/* Standard input as Python's sys.stdin gives it in a UTF-8 locale: decoded strictly, so that bytes that are not UTF-8
   raise UnicodeDecodeError (a ValueError in Python) each time it is read, as a script's read of it would have. */
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
function readStdin() {
  if (stdinText === null) {
    let buf;
    try { buf = fs.readFileSync(0); } catch (_) { buf = Buffer.alloc(0); }
    try { stdinText = STRICT_UTF8.decode(buf); } catch (_) { stdinText = { undecodable: true }; }
  }
  if (typeof stdinText !== 'string') {
    const e = new Error("'utf-8' codec can't decode the bytes of standard input: invalid utf-8");
    e.name = 'UnicodeDecodeError';
    throw e;
  }
  return stdinText;
}

/**
 * Runs `main(argv, io)` as this process: its arguments, its standard input (read when main asks for it), its
 * environment; writes what it wrote and exits with its status. An exception main did not catch is written to standard
 * error with its stack and the exit status is 1, as Python's for an uncaught exception.
 */
function run_cli(main, { argv = process.argv.slice(2) } = {}) {
  const out = [];
  const err = [];
  const io = { argv, env: process.env, stdin: readStdin, out: (t) => { out.push(String(t)); }, err: (t) => { err.push(String(t)); } };
  let code = 0;
  try {
    const got = main(argv, io);
    code = typeof got === 'number' ? got : 0;
  } catch (e) {
    if (e instanceof SystemExit) {
      if (typeof e.code === 'number') code = e.code;
      else { err.push(`${e.code}\n`); code = 1; }
    } else {
      err.push(`${(e && e.stack) || e}\n`);
      code = 1;
    }
  }
  if (out.length) fs.writeSync(1, out.join(''));
  if (err.length) fs.writeSync(2, err.join(''));
  process.exitCode = code;
  return code;
}

module.exports = {
  SystemExit, PyFloat, py_float, is_dict, is_object, truthy, type_name, py_error, is_int, numeric, bind, kw, json_dumps,
  json_loads, match, fullmatch, search, shlex_quote, SPACE, is_space, strip, str_split, cp_length, cp_head, isdigit,
  hex, repr_str, float_repr, py_repr, py_str, os_path, fspath, home, makedirs, OSError, is_os_error, given_paths,
  oserror, STRERROR, STRERROR_DARWIN, OS_CLASSES, isoformat, sleep, run_cli,
};
