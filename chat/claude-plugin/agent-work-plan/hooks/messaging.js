// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/messaging.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Messages between conversations through Agent Tower, as its docs/protocol.md describes them: the first line Agent Tower
 * puts before a message, the requests a conversation writes, and the messages each pair has sent in the last ten minutes.
 *
 * The first line is
 *
 *     Message from "<title>" (<source id>:<session id>), not from the user:
 *
 * and only the whole line counts. Agent Tower's src/message-line.js keeps the same rules, and the tests check the two
 * against one set of examples. Both count code points and avoid regular expression classes for white space, whose members
 * differ between JavaScript and Python.
 *
 * request_message() writes <shared folder>/messages/<key>.json and waits for <key>.result.json, which the VS Code window
 * or Agent Tower's conversation host that takes the request writes. message.js runs it for an agent whose commands name
 * the conversation in their environment; an agent's own tool can call it the same way.
 *
 * It does what messaging.py does, with these pieces of Python written out below:
 *   - A function whose parameters have defaults takes them in order, or by name in an options object given last (kw()):
 *     request_message('send', sid, { to, text, via: 'tool' }).
 *   - Values that come from a file or a caller are tested, formatted and iterated as Python does with them (truthy(),
 *     pyStr(), pyRepr(), iterOf(), pyPercent()); lengths and slices of text count code points.
 *   - A file is read as open(path, encoding="utf-8") and json.load read it: strict UTF-8, NaN and Infinity taken, and a
 *     number written with a fraction or an exponent kept as a float (PyFloat), so that pairs.json is written back with
 *     the bytes Python wrote and an int is told from a float where Python tells them apart.
 *   - Paths are put together as os.path does (posixpath, or ntpath on Windows), and an error of the file system is worded
 *     as str() of Python's OSError.
 *   - proc_alive is required when it is first needed, and a plugin without it is one that cannot name this machine, as
 *     an ImportError was.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const { PyFloat, py_float, json_dumps, sleep } = require('./pycompat');
const A = require('./plan_agent');
const { LOCK_SUFFIX, SESSION_NAME, refused_write, write_atomic, match_end } = require('./plan_common');

const WINDOWS = process.platform === 'win32';

/* ---- Python's view of values ---- */

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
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

/* An exception under Python's class name `name`. */
function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* d.get(key) on a dict: its value at `key`, or null. */
const get = (d, key) => (isDict(d) && Object.prototype.hasOwnProperty.call(d, key) && d[key] !== undefined ? d[key] : null);
/* d.get(key), raising what Python raised when `d` is not a dict. */
function pget(d, key) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return get(d, key);
}
/* d[key], raising what Python raised when `d` has no such key or is not a dict. */
function item(d, key) {
  if (!isDict(d)) throw new TypeError(`'${typeName(d)}' object is not subscriptable`);
  if (!Object.prototype.hasOwnProperty.call(d, key)) throw pyError('KeyError', reprStr(key));
  return d[key];
}
/* d[key] = value, also for a key such as "__proto__". */
function setKey(d, key, value) {
  Object.defineProperty(d, key, { value, writable: true, enumerable: true, configurable: true });
}

/* Whether `v` is an int or a float, not a bool. */
const isNum = (v) => typeof v === 'number' || v instanceof PyFloat;
/* Whether `v` is an int, not a bool: a float read from a file is a PyFloat, one a caller gives has a fraction. */
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
/* isinstance(v, int), which a bool is too. */
const isPyInt = (v) => isInt(v) || typeof v === 'boolean';
/* Whether `v` is a float. */
const isFloat = (v) => v instanceof PyFloat || (typeof v === 'number' && !Number.isInteger(v));
/* Whether Python takes `v` as a number in arithmetic: an int, a float or a bool. */
const numeric = (v) => isNum(v) || typeof v === 'boolean';
/* The value of number `v`. */
const num = (v) => (v instanceof PyFloat ? v.value : typeof v === 'boolean' ? Number(v) : v);

/* a + b and a - b of two numbers, a float when either is one; the TypeError Python raised for anything else. */
function arith(op, a, b) {
  if (!numeric(a) || !numeric(b)) throw new TypeError(`unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`);
  const got = op === '+' ? num(a) + num(b) : num(a) - num(b);
  return isFloat(a) || isFloat(b) ? py_float(got) : got;
}
const plus = (a, b) => arith('+', a, b);
const minus = (a, b) => arith('-', a, b);
/* max(a, b) and min(a, b) of two numbers: the first unless the second is past it. */
function order(a, b) {
  if (!numeric(a) || !numeric(b)) throw new TypeError(`'<' not supported between instances of '${typeName(b)}' and '${typeName(a)}'`);
  return num(a) - num(b);
}
const pmax = (a, b) => (order(b, a) > 0 ? b : a);
const pmin = (a, b) => (order(b, a) < 0 ? b : a);

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* What `for x in v` walks: a list's items, a string's characters, a dict's keys; TypeError for anything else. */
function iterOf(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/* sorted(values) for numbers: stable, by value; the TypeError Python raised for two that do not compare. */
function sortNumbers(values) {
  if (values.length > 1) {
    const bad = values.find((v) => !numeric(v));
    if (bad !== undefined) throw new TypeError(`'<' not supported between instances of '${typeName(bad)}' and 'int'`);
  }
  return [...values].sort((x, y) => (num(x) < num(y) ? -1 : num(x) > num(y) ? 1 : 0));
}

/* The characters str.isspace() is true of, which strip() takes away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';

/* s.strip(), or s.strip(chars). */
function strip(s, chars = SPACE) {
  let i = 0;
  let j = s.length;
  while (i < j && chars.includes(s[i])) i += 1;
  while (j > i && chars.includes(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* len(s), in code points. */
function cpLength(s) {
  let n = 0;
  for (const _ of s) n += 1; // eslint-disable-line no-unused-vars
  return n;
}

/* s[:n], in code points. */
function cpHead(s, n) {
  if (s.length <= n) return s;
  let out = '';
  let count = 0;
  for (const c of s) {
    if (count >= n) break;
    out += c;
    count += 1;
  }
  return out;
}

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

/* str() of an int. */
const intStr = (n) => (Math.abs(n) < 1e21 ? String(n) : BigInt(n).toString());

/* repr() of a value json.load can give. */
function pyRepr(v) {
  if (typeof v === 'string') return reprStr(v);
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v instanceof PyFloat) return floatStr(v.value);
  if (typeof v === 'number') return Number.isInteger(v) ? intStr(v) : floatStr(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  if (typeof v === 'function') return `<function ${v.name}>`;
  return String(v);
}

/* str() of a value json.load can give. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* ascii() of a value: its repr() with every character past U+007F escaped. */
function pyAscii(v) {
  let out = '';
  for (const c of pyRepr(v)) {
    const n = c.codePointAt(0);
    out += n < 0x80 ? c : n <= 0xff ? `\\x${hex(n, 2)}` : n <= 0xffff ? `\\u${hex(n, 4)}` : `\\U${hex(n, 8)}`;
  }
  return out;
}

/* int(v): a number truncated, a bool as 0 or 1, a string of decimal digits read; Python's errors for anything else. */
function pyInt(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const t = strip(v);
    if (!/^[+-]?[0-9]+(?:_[0-9]+)*$/.test(t)) throw pyError('ValueError', `invalid literal for int() with base 10: ${reprStr(v)}`);
    return Number(t.replace(/_/g, '')) || 0;
  }
  if (!isNum(v)) throw new TypeError(`int() argument must be a string, a bytes-like object or a number, not '${typeName(v)}'`);
  const n = num(v);
  if (Number.isNaN(n)) throw pyError('ValueError', 'cannot convert float NaN to integer');
  if (!Number.isFinite(n)) throw pyError('OverflowError', 'cannot convert float infinity to integer');
  return Math.trunc(n) || 0;
}

/* round(v) of a number: to the nearest int, a half to the even one. */
function pyRound(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (!isNum(v)) throw new TypeError(`type ${typeName(v)} doesn't define __round__ method`);
  const n = num(v);
  if (Number.isNaN(n)) throw pyError('ValueError', 'cannot convert float NaN to integer');
  if (!Number.isFinite(n)) throw pyError('OverflowError', 'cannot convert float infinity to integer');
  const f = Math.floor(n);
  const d = n - f;
  const r = d > 0.5 ? f + 1 : d < 0.5 ? f : f % 2 === 0 ? f : f + 1;
  return r || 0;
}

/* The int "%d" formats `v` as: a number truncated, a bool as 0 or 1; Python's errors for anything else. */
function dValue(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (!isNum(v)) throw new TypeError(`%d format: a number is required, not ${typeName(v)}`);
  return pyInt(v);
}
/* "%d" % v. */
const pyD = (v) => intStr(dValue(v));

/* Python's `fmt % arg` for one argument that is not a tuple: the conversions %s, %r, %a, %d, %i, %u, %x, %X, %o, %c and
   %% with their flags, width and precision, a "(key)" taken from a dict, and Python's errors for a format that takes
   no argument or more than one. A dict or a list counts as a mapping, which Python does not ask to be used. */
function pyPercent(fmt, arg) {
  if (typeof fmt !== 'string') throw new TypeError(`unsupported operand type(s) for %: '${typeName(fmt)}' and '${typeName(arg)}'`);
  const mapping = isDict(arg) || Array.isArray(arg);
  const chars = [...fmt];
  let used = 0;
  let out = '';
  let i = 0;
  while (i < chars.length) {
    if (chars[i] !== '%') {
      out += chars[i];
      i += 1;
      continue;
    }
    let j = i + 1;
    let value;
    let keyed = false;
    if (chars[j] === '(') {
      if (!mapping) throw new TypeError('format requires a mapping');
      let depth = 1;
      const begin = j + 1;
      j += 1;
      while (j < chars.length && depth) {
        if (chars[j] === '(') depth += 1;
        else if (chars[j] === ')') depth -= 1;
        j += 1;
      }
      if (depth) throw pyError('ValueError', 'incomplete format key');
      const key = chars.slice(begin, j - 1).join('');
      if (Array.isArray(arg)) throw new TypeError('list indices must be integers or slices, not str');
      value = item(arg, key);
      keyed = true;
    }
    let flags = '';
    while (j < chars.length && '-+ #0'.includes(chars[j])) { flags += chars[j]; j += 1; }
    let width = '';
    while (j < chars.length && /[0-9]/.test(chars[j])) { width += chars[j]; j += 1; }
    let precision = null;
    if (chars[j] === '.') {
      j += 1;
      precision = '';
      while (j < chars.length && /[0-9]/.test(chars[j])) { precision += chars[j]; j += 1; }
    }
    if (chars[j] === '*' || width === '*') throw new TypeError('* wants int');
    while (j < chars.length && 'hlL'.includes(chars[j])) j += 1;
    const conv = chars[j];
    if (conv === undefined) throw pyError('ValueError', 'incomplete format');
    if (conv === '%') {
      out += '%';
      i = j + 1;
      continue;
    }
    if (!'sraiduxXoc'.includes(conv)) {
      throw pyError('ValueError', `unsupported format character '${conv}' (0x${conv.codePointAt(0).toString(16)}) at index ${j}`);
    }
    if (!keyed) {
      if (used) throw new TypeError('not enough arguments for format string');
      value = arg;
      used += 1;
    }
    const prec = precision === null ? null : Number(precision || '0');
    let text;
    let sign = '';
    let numberish = false;
    if (conv === 's' || conv === 'r' || conv === 'a') {
      text = conv === 's' ? pyStr(value) : conv === 'r' ? pyRepr(value) : pyAscii(value);
      if (prec !== null) text = cpHead(text, prec);
    } else if (conv === 'c') {
      if (typeof value === 'string') {
        if (cpLength(value) !== 1) throw new TypeError('%c requires int or char');
        text = value;
      } else if (isPyInt(value)) {
        const n = num(value);
        if (n < 0 || n > 0x10ffff) throw pyError('OverflowError', '%c arg not in range(0x110000)');
        text = String.fromCodePoint(n);
      } else throw new TypeError('%c requires int or char');
    } else {
      numberish = true;
      if (!numeric(value)) {
        const what = conv === 'x' || conv === 'X' || conv === 'o' ? `%${conv} format: an integer is required` : `%${conv} format: a number is required`;
        throw new TypeError(`${what}, not ${typeName(value)}`);
      }
      if ('xXo'.includes(conv) && isFloat(value)) throw new TypeError(`%${conv} format: an integer is required, not float`);
      const n = dValue(value);
      const base = conv === 'x' || conv === 'X' ? 16 : conv === 'o' ? 8 : 10;
      let digits = BigInt(n < 0 ? -n : n).toString(base);
      if (conv === 'X') digits = digits.toUpperCase();
      if (prec !== null) digits = digits.padStart(prec, '0');
      if (flags.includes('#') && base !== 10) digits = (base === 16 ? `0${conv}` : '0o') + digits;
      sign = n < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
      text = digits;
    }
    const w = Number(width || '0');
    const length = cpLength(sign) + cpLength(text);
    if (length < w) {
      const pad = w - length;
      if (flags.includes('-')) text = `${sign}${text}${' '.repeat(pad)}`;
      else if (numberish && flags.includes('0')) {
        const prefix = text.startsWith('0x') || text.startsWith('0X') || text.startsWith('0o') ? text.slice(0, 2) : '';
        text = `${sign}${prefix}${'0'.repeat(pad)}${text.slice(prefix.length)}`;
      } else text = `${' '.repeat(pad)}${sign}${text}`;
    } else text = `${sign}${text}`;
    out += text;
    i = j + 1;
  }
  if (!used && !mapping) throw new TypeError('not all arguments converted during string formatting');
  return out;
}

/* `impl` taking its parameters `names` in order or by name, as Python binds them: in order, then by name from a last
   options object (a plain object with at least one key, every key a parameter name). A parameter not given is
   undefined, so that its default applies; a call that fits none raises the TypeError Python raised for it. */
function kw(names, required, impl, name = impl.name) {
  const fn = (...given) => {
    const args = [...given];
    const last = args[args.length - 1];
    let named = {};
    if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype) {
      const keys = Object.keys(last);
      if (keys.length && keys.every((k) => names.includes(k))) {
        named = last;
        args.pop();
      }
    }
    if (args.length > names.length) {
      const takes = required === names.length ? `${names.length} positional argument${names.length === 1 ? '' : 's'}`
        : `from ${required} to ${names.length} positional arguments`;
      throw new TypeError(`${name}() takes ${takes} but ${args.length} were given`);
    }
    const out = names.map((_, i) => args[i]);
    for (const [k, v] of Object.entries(named)) {
      const i = names.indexOf(k);
      if (i < args.length) throw new TypeError(`${name}() got multiple values for argument '${k}'`);
      out[i] = v;
    }
    const missing = names.slice(0, required).filter((k, i) => i >= args.length && !(k in named));
    if (missing.length) {
      const list = missing.map((k) => `'${k}'`);
      const said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
      throw new TypeError(`${name}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${said}`);
    }
    return impl(...out);
  };
  Object.defineProperty(fn, 'name', { value: name });
  return fn;
}

/* ---- os.path ---- */

const SEPS = WINDOWS ? '\\/' : '/';

/* os.fspath(v) for a string: `v` itself, or the TypeError Python raised for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(v)}`);
}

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

/* os.path.join(a, ...parts). */
function join(a, ...parts) {
  for (const b of [a, ...parts]) if (typeof b !== 'string') throw new TypeError(`join() argument must be str or bytes, not '${typeName(b)}'`);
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

/* os.path.expanduser('~'). On POSIX: HOME without its trailing slashes ('/' when nothing is left), else the home folder
   of the user's password entry, else '~'. On Windows: USERPROFILE, else HOMEDRIVE joined with HOMEPATH, else '~'. */
function userHome() {
  const env = process.env;
  if (WINDOWS) {
    if ('USERPROFILE' in env) return env.USERPROFILE;
    if (!('HOMEPATH' in env)) return '~';
    return join('HOMEDRIVE' in env ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let found;
  if ('HOME' in env) found = env.HOME;
  else {
    try { found = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return found.replace(/\/+$/, '') || '/';
}

function statOf(p) {
  try { return fs.statSync(p); } catch (_) { return null; }
}
const exists = (p) => statOf(p) !== null;
const isdir = (p) => { const st = statOf(p); return Boolean(st && st.isDirectory()); };

/* ---- OSError ---- */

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

/* Whether `e` is an error of the file system, as Node's fs raises it: what Python raised as OSError. */
const isOSError = (e) => !!e && typeof e.code === 'string' && typeof e.errno === 'number'
  && Object.prototype.hasOwnProperty.call(os.constants.errno, e.code);

/* str() of the OSError Python raised for `e`, an error Node's fs raised: "[Errno 2] No such file or directory: 'path'",
   with " -> 'other path'" for one of two paths. */
function osErrorText(e) {
  const darwin = process.platform === 'darwin' ? STRERROR_DARWIN[e.code] : undefined;
  const said = /^[A-Z0-9_]+: ([^,]*)/.exec(String(e.message));
  const words = darwin || STRERROR[e.code] || (said ? said[1].charAt(0).toUpperCase() + said[1].slice(1) : e.code);
  let text = `[Errno ${os.constants.errno[e.code]}] ${words}`;
  if (typeof e.path === 'string' && typeof e.dest === 'string') text += `: ${reprStr(e.path)} -> ${reprStr(e.dest)}`;
  else if (typeof e.path === 'string') text += `: ${reprStr(e.path)}`;
  return text;
}

/* os.makedirs(name, mode=mode, exist_ok=exist_ok): each missing folder made in turn, `mode` for the last one only, the
   error the first one that fails raised. */
function makedirs(name, mode = 0o777, exist_ok = false) {
  let [head, tail] = splitPath(fspath(name));
  if (!tail) [head, tail] = splitPath(head);
  if (head && tail && !exists(head)) {
    try {
      makedirs(head, 0o777, exist_ok);
    } catch (e) {
      if (!(isOSError(e) && e.code === 'EEXIST')) throw e;
    }
    if (tail === '.') return;
  }
  try {
    fs.mkdirSync(name, { mode });
  } catch (e) {
    if (!exist_ok || !isdir(name)) throw e;
  }
}

/* Whether requiring a module failed because it is not there, as Python's ImportError. */
const notThere = (e) => !!e && e.code === 'MODULE_NOT_FOUND';

/* proc_alive, or null when this plugin has none. */
function procAlive() {
  try {
    return require('./proc_alive');
  } catch (e) {
    if (notThere(e)) return null;
    throw e;
  }
}

/* ---- Reading files as Python reads them ---- */

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* open(path, encoding="utf-8").read(): strict UTF-8, its BOM kept, \r\n and \r read as \n. */
function readText(path) {
  let text;
  const buf = fs.readFileSync(fspath(path));
  try {
    text = UTF8.decode(buf);
  } catch (_) {
    throw pyError('UnicodeDecodeError', "'utf-8' codec can't decode the bytes: invalid utf-8");
  }
  return text.replace(/\r\n?/g, '\n');
}

const JSON_SPACE = /[ \t\n\r]*/y;
const JSON_NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_PLAIN = /[^"\\\x00-\x1f]*/y;
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const JSON_CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => py_float(NaN)],
  ['Infinity', () => py_float(Infinity)], ['-Infinity', () => py_float(-Infinity)]];

/* json.loads(text), as Python's decoder reads it: a whole number as a number; one written with a fraction or an
   exponent, and NaN, Infinity and -Infinity, as PyFloat; anything else raises JSONDecodeError, a ValueError. */
function jsonLoads(s) {
  const refuse = (what) => { throw pyError('JSONDecodeError', what); };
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
      if (ch === undefined) refuse('Unterminated string');
      if (ch !== '\\') refuse('Invalid control character');
      const e = s[i + 1];
      if (e === 'u') {
        const h = s.slice(i + 2, i + 6);
        if (!/^[0-9A-Fa-f]{4}$/.test(h)) refuse('Invalid \\uXXXX escape');
        out += String.fromCharCode(parseInt(h, 16));
        i += 6;
      } else if (e !== undefined && Object.prototype.hasOwnProperty.call(JSON_ESCAPES, e)) {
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
      const o = {};
      if (s[i] === '}') { i += 1; return o; }
      for (;;) {
        if (s[i] !== '"') refuse('Expecting property name enclosed in double quotes');
        const k = string();
        skip();
        if (s[i] !== ':') refuse("Expecting ':' delimiter");
        i += 1;
        skip();
        setKey(o, k, value());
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
    for (const [word, make] of JSON_CONSTANTS) if (s.startsWith(word, i)) { i += word.length; return make(); }
    JSON_NUMBER.lastIndex = i;
    const m = JSON_NUMBER.exec(s);
    if (!m) refuse('Expecting value');
    i = JSON_NUMBER.lastIndex;
    if (m[1] === undefined && m[2] === undefined) return Number(m[0]) || 0;
    return py_float(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data');
  return got;
}

/* json.load(open(path, encoding="utf-8")). */
const readJson = (path) => jsonLoads(readText(path));

/* Whether `e` is what Python's `except (OSError, ValueError)` took for a read of a file as JSON. */
const readFailed = (e) => isOSError(e) || (!!e && ['JSONDecodeError', 'UnicodeDecodeError'].includes(e.name));

/* time.time(). */
const clock = () => Date.now() / 1000;

/* ---- The first line of a message ---- */

const PREFIX = 'Message from "';
const MIDDLE = '" (';
const SUFFIX = '), not from the user:';
const MAX_TITLE = 200;
const MAX_ID = 200;
// The longest text a message can carry: deliver() takes 20000 characters, and the first line goes before the text.
const MAX_TEXT = 19000;
// Applied with match_end(): Python's $ also matches before a final newline.
const SOURCE = /^[A-Za-z0-9._-]{1,64}$/;
// The marks of Agent Tower's src/title-marks.js, each with an optional variation selector.
const MARKS = new RegExp('(?:\u{1F451}|\u{1F6CE}|\u{1F514}|\u{1F4E9}|\u2709|\u23F3)[\uFE0E\uFE0F]?', 'u');
const MARKS_EVERY = new RegExp(MARKS.source, 'gu');

/* ord(c). */
function ord(c) {
  if (typeof c !== 'string') throw new TypeError(`ord() expected string of length 1, but ${typeName(c)} found`);
  const n = cpLength(c);
  if (n !== 1) throw new TypeError(`ord() expected a character, but string of length ${n} found`);
  return c.codePointAt(0);
}

/* A control character, or one of the line and paragraph separators. */
function _breaks(c) {
  const n = ord(c);
  return n < 0x20 || n === 0x7f || n === 0x85 || n === 0x2028 || n === 0x2029;
}

function _usable_session(sid) {
  if (typeof sid !== 'string') return false;
  const cs = [...sid];
  return cs.length > 0 && cs.length <= MAX_ID && !cs.some((c) => _breaks(c)) && cs[0] !== ' ' && cs[cs.length - 1] !== ' ';
}

/* Keeps a line break or a " in the text from ending the first line or its quoted title. */
function _plain(s) {
  return iterOf(s).map((c) => (_breaks(c) ? ' ' : c === '"' ? "'" : c)).join('');
}

function cleanTitle(title, session_id = '') {
  let s = _plain((typeof title === 'string' ? title : '').replace(MARKS_EVERY, ' '));
  s = strip(s.replace(/ {2,}/g, ' '), ' ');
  s = strip(cpHead(s, MAX_TITLE), ' ');
  return s || strip(cpHead(_plain(typeof session_id === 'string' ? session_id : ''), MAX_TITLE), ' ');
}
const clean_title = kw(['title', 'session_id'], 1, cleanTitle, 'clean_title');

/* The first line for a message from that conversation, or "" when either id does not fit in it. */
function first_line(title, source_id, session_id) {
  if (typeof source_id !== 'string' || !match_end(SOURCE, source_id) || !_usable_session(session_id)) return '';
  return `${PREFIX}${cleanTitle(title, session_id)}${MIDDLE}${source_id}:${session_id}${SUFFIX}`;
}

function compose(title, source_id, session_id, text) {
  const line = first_line(title, source_id, session_id);
  return line ? `${line}\n${pyStr(or(text, ''))}` : '';
}

function parse_line(line) {
  if (typeof line !== 'string') return null;
  const s = line.endsWith('\r') ? line.slice(0, -1) : line;
  if (!s.startsWith(PREFIX) || !s.endsWith(SUFFIX) || cpLength(s) < PREFIX.length + SUFFIX.length) return null;
  const inner = s.slice(PREFIX.length, s.length - SUFFIX.length);
  const cut = inner.indexOf(MIDDLE);
  if (cut < 0) return null;
  const title = inner.slice(0, cut);
  const rest = inner.slice(cut + MIDDLE.length);
  const colon = rest.indexOf(':');
  if (colon < 0) return null;
  const source_id = rest.slice(0, colon);
  const session_id = rest.slice(colon + 1);
  if (cpLength(title) > MAX_TITLE || [...title].some((c) => _breaks(c) || c === '"')) return null;
  if (!match_end(SOURCE, source_id) || !_usable_session(session_id)) return null;
  return { title, sourceId: source_id, sessionId: session_id, key: `${source_id}:${session_id}` };
}

function message_from(text) {
  if (typeof text !== 'string') return null;
  const end = text.indexOf('\n');
  const got = parse_line(end < 0 ? text : text.slice(0, end));
  if (got) got.body = end < 0 ? '' : text.slice(end + 1);
  return got;
}

function is_message(text) {
  return message_from(text) !== null;
}

function messages_in(text) {
  if (typeof text !== 'string') return [];
  return text.split('\n').map(parse_line).filter((m) => m);
}

/* ---- Requests ---- */

const MESSAGES_DIR = 'messages';
const PAIRS_FILE = 'pairs.json';
const FORMAT = 1;
const KEY = /^[0-9a-z]{12,40}$/;
// The window that takes a request checks with the sender's extension that this conversation made it (up to about 10
// seconds), then hands the message over, which settles within about 40 seconds.
const MESSAGE_WAIT = 15.0;
const MESSAGE_CLAIMED_WAIT = 50.0;
// How long a request may wait to be taken while an Agent Tower window or its conversation host runs: one that is busy
// for a while, as on a machine that stalls, still takes it. The whole wait stays within MESSAGE_WAIT +
// MESSAGE_CLAIMED_WAIT. Agent Tower's src/messages.js LATE_MS, after which a window drops a request, is longer.
const MESSAGE_LIVE_WAIT = 45.0;
const MESSAGE_POLL = 0.2;
// Agent Tower's src/attention.js: a window rewrites attention/<window>.json at least every 20 seconds, and a file older
// than STALE_MS is a window that has gone.
const ATTENTION_DIR = 'attention';
const ATTENTION_STALE = 60.0;
// Agent Tower's src/agent-host/owner.js: the folder of the records the conversation host of each machine keeps while it
// takes the requests, one <machine>.json for each machine sharing this home folder (proc_alive.machine_name()).
const HOST_DIR = 'host-modules';

function shared_home() {
  return process.env.AGENT_WORK_PLAN_HOME || join(userHome(), '.agent-work-plan');
}

function messagesDir(home = null) {
  return join(truthy(home) ? home : shared_home(), MESSAGES_DIR);
}
const messages_dir = kw(['home'], 0, messagesDir, 'messages_dir');

function _read_json(path) {
  let got;
  try {
    got = readJson(path);
  } catch (e) {
    if (readFailed(e)) return null;
    throw e;
  }
  return isDict(got) ? got : null;
}

/* The file of this machine's conversation host record, or null when this machine cannot be named here. */
function hostRecord(home = null) {
  const P = procAlive();
  if (!P) return null;
  return join(truthy(home) ? home : shared_home(), HOST_DIR, `${P.machine_name()}.json`);
}
const host_record = kw(['home'], 0, hostRecord, 'host_record');

/* `now` * 1000, as Python multiplies it: a number or a bool as a number; a string or a list repeated, which the first
   subtraction then refuses; anything else the TypeError Python raised. */
function times1000(now) {
  if (numeric(now)) return isFloat(now) ? py_float(num(now) * 1000) : num(now) * 1000;
  if (typeof now === 'string' || Array.isArray(now)) return now;
  throw new TypeError(`unsupported operand type(s) for *: '${typeName(now)}' and 'int'`);
}

/* Whether something that takes requests runs here: an Agent Tower window, whose attention file was rewritten in the last
   ATTENTION_STALE seconds, or Agent Tower's conversation host, whose record (this machine's, host_record()) names a live
   process. A host record with the pid domain of another machine sharing this home folder (its "domain") names a process
   that cannot be checked here, and that host is not one that runs here. */
function takerRuns(home = null, now = null) {
  const base = truthy(home) ? home : shared_home();
  const nowMs = times1000(now === null ? clock() : now);
  const folder = join(base, ATTENTION_DIR);
  let names;
  try {
    names = fs.readdirSync(folder);
  } catch (e) {
    if (!isOSError(e)) throw e;
    names = [];
  }
  for (const name of names) {
    const got = name.endsWith('.json') ? _read_json(join(folder, name)) : null;
    const at = truthy(got) ? get(got, 'at') : null;
    if (isNum(at) && num(minus(nowMs, at)) < ATTENTION_STALE * 1000) return true;
  }
  const record = hostRecord(base);
  const host = record ? _read_json(record) : null;
  const pid = truthy(host) && get(host, 'by') === 'host' ? get(host, 'pid') : null;
  if (!isInt(pid) || pid <= 0) return false;
  const P = procAlive();
  if (!P) return false;
  return P.here(get(host, 'domain')) && P.alive(pid);
}
const taker_runs = kw(['home', 'now'], 0, takerRuns, 'taker_runs');

function _answer(path) {
  let got;
  try {
    got = readJson(path);
  } catch (e) {
    if (readFailed(e)) return null;
    throw e;
  }
  try {
    fs.unlinkSync(path);
  } catch (e) {
    if (!isOSError(e)) throw e;
  }
  got = isDict(got) ? got : {};
  setKey(got, 'outcome', pyStr(or(get(got, 'outcome'), 'failed')));
  setKey(got, 'reason', pyStr(or(get(got, 'reason'), '')));
  return got;
}

/* Asks Agent Tower to send `text` from conversation `session_id` to conversation `to` ("<source id>:<session id>"), with
   `kind` "send", or to list the conversations it can reach, with `kind` "list".

   Returns an object with "outcome" and "reason". For "send", a window answers with one of "submitted", "drafted",
   "notReceived" and "uncertain" as deliver() gives them, "native" when the two conversations share a channel of their
   own (with "channel" and "instruction", the way to send there), or "refused" (the request was not taken further, as
   when the pair has reached its limit); for "list", "listed" with "conversations". Before any request is written, a
   request that cannot be made is "refused". It is "untaken" when neither a window nor Agent Tower's conversation host
   took the request within `wait` seconds, or within `live_wait` while one of them runs (taker_runs()), which withdraws
   it, and "unclear" when one took it and gave no answer within `claimed_wait` seconds of taking it; all in all it waits
   at most `wait` + `claimed_wait` seconds. "failed" means the request could not be written. */
function requestMessage(kind, session_id, to = '', text = '', home = null, via = 'command', wait = MESSAGE_WAIT,
  claimed_wait = MESSAGE_CLAIMED_WAIT, live_wait = MESSAGE_LIVE_WAIT) {
  const refused = (why) => ({ outcome: 'refused', reason: why });
  if (kind !== 'send' && kind !== 'list') return refused(`${pyRepr(kind)} is not a kind of request`);
  if (typeof session_id !== 'string' || !match_end(SESSION_NAME, session_id)) {
    return refused(`${pyRepr(session_id)} is not a ${pyStr(A.AGENT)} conversation id`);
  }
  const asking = { format: FORMAT, kind, from: { sourceId: A.SOURCE_ID, sessionId: session_id }, via };
  // The machine this runs on is the sender's: Agent Tower's src/messages.js leaves a request to the windows and the
  // conversation host of that machine for a while, on a home folder several machines share.
  const P = procAlive();
  if (P) asking.domain = P.pid_domain();
  if (kind === 'send') {
    const target = typeof to === 'string' ? strip(to) : '';
    if (!target.includes(':')) return refused('give the conversation to send to as <source id>:<session id>, the key the list gives');
    const body = typeof text === 'string' ? text : '';
    if (!strip(body)) return refused('the message is empty');
    const length = cpLength(body);
    if (length > MAX_TEXT) return refused(`the message is ${length} characters long; at most ${MAX_TEXT} fit`);
    asking.to = target;
    asking.text = body;
  }
  const folder = messagesDir(home);
  const key = `${Date.now().toString(16)}${crypto.randomBytes(6).toString('hex')}`;
  asking.key = key;
  asking.at = Date.now();
  const request = join(folder, `${key}.json`);
  const answer = join(folder, `${key}.result.json`);
  try {
    makedirs(folder, 0o700, true);
    write_atomic(request, json_dumps(asking, { ensure_ascii: false }));
  } catch (e) {
    if (!isOSError(e)) throw e;
    return { outcome: 'failed', reason: `the request could not be written (${osErrorText(e)})`, why: refused_write(e) };
  }
  const start = clock();
  const limit = plus(plus(start, wait), claimed_wait);
  let taken_at = null;
  // Whether a window or the conversation host runs, read once the first wait is over.
  let runs = null;
  for (;;) {
    const got = _answer(answer);
    if (got) return got;
    const now = clock();
    if (taken_at === null && !exists(request)) taken_at = now;
    if (taken_at !== null) {
      const until = pmin(plus(taken_at, claimed_wait), pmax(limit, taken_at));
      if (now >= num(until)) {
        return { outcome: 'unclear', reason: `a VS Code window took the request but gave no answer within ${pyRound(minus(until, taken_at))} seconds` };
      }
    } else if (now >= num(plus(start, wait))) {
      if (runs === null) runs = takerRuns(home, now);
      if (runs && now < num(plus(start, pmin(pmax(live_wait, wait), plus(wait, claimed_wait))))) {
        sleep(MESSAGE_POLL);
        continue;
      }
      const withdrawn = join(folder, `${key}.withdrawn`);
      try {
        fs.renameSync(request, withdrawn);
      } catch (e) {
        if (!isOSError(e)) throw e;
        taken_at = now;
        continue;
      }
      try {
        fs.unlinkSync(withdrawn);
      } catch (e) {
        if (!isOSError(e)) throw e;
      }
      const waited = runs ? pmin(pmax(live_wait, wait), plus(wait, claimed_wait)) : wait;
      return { outcome: 'untaken', reason: `neither a VS Code window nor Agent Tower's conversation host took the request within ${pyRound(waited)} seconds` };
    }
    sleep(MESSAGE_POLL);
  }
}
const request_message = kw(['kind', 'session_id', 'to', 'text', 'home', 'via', 'wait', 'claimed_wait', 'live_wait'], 2,
  requestMessage, 'request_message');

/*
 * <shared folder>/messages/pairs.json, written whole under the lock <pairs.json>.lock (a directory, as plan_lock makes
 * one), by Agent Tower for its own channel and by steward-send-guard.js for Claude Code's SendMessage:
 *
 *   {"format": 2, "max": N, "pairs": [{"a": KEY, "b": KEY, "sent": [TIME], "notice": {"at", "n", "until", "from", "titles"}}]}
 *
 * `max` is the agentTower.messages.maxPerTenMinutes setting, which a window writes when it starts taking requests and
 * when the setting changes; 0 is no limit. A pair is the two keys in either order; `sent` holds the times of the pair's
 * messages in the last ten minutes, and `notice` is the record of its first refusal in that time, which Agent Tower's
 * supervisors read to tell the lead of either conversation (src/supervisors/notices.js). Times are epoch milliseconds.
 * A file of another format reads as empty.
 */
const PAIRS_FORMAT = 2;
const DEFAULT_MAX = 30;
const MAX_LIMIT = 1000;
const WINDOW = 10 * 60 * 1000;
const PAIRS_LOCK_STALE = 10.0;
const PAIRS_LOCK_WAIT = 2.0;
const MAX_PAIRS = 1000;

function pairsPath(home = null) {
  return join(messagesDir(home), PAIRS_FILE);
}
const _pairs_path = kw(['home'], 0, pairsPath, '_pairs_path');

function _time(v) {
  return isNum(v) && num(v) >= 0 ? v : 0;
}

function _notice(v) {
  if (!isDict(v) || !(num(_time(get(v, 'at'))) > 0)) return null;
  const given = isDict(get(v, 'titles')) ? v.titles : {};
  const titles = {};
  for (const k of Object.keys(given)) if (typeof given[k] === 'string') setKey(titles, k, cpHead(given[k], MAX_TITLE));
  return { at: _time(get(v, 'at')), n: _time(get(v, 'n')), until: _time(get(v, 'until')),
    from: typeof get(v, 'from') === 'string' ? v.from : '', titles };
}

/* {max, pairs} from the file, with max DEFAULT_MAX when the file gives no limit. */
function readPairs(home = null) {
  let d;
  try {
    d = readJson(pairsPath(home));
  } catch (e) {
    if (!readFailed(e)) throw e;
    d = {};
  }
  const format = isDict(d) ? get(d, 'format') : null;
  d = isDict(d) && numeric(format) && num(format) === PAIRS_FORMAT ? d : {};
  let limit = get(d, 'max');
  limit = isInt(limit) && limit >= 0 && limit <= MAX_LIMIT ? limit : DEFAULT_MAX;
  const pairs = [];
  const given = get(d, 'pairs');
  for (const p of Array.isArray(given) ? given : []) {
    if (isDict(p) && typeof get(p, 'a') === 'string' && typeof get(p, 'b') === 'string') {
      const times = Array.isArray(get(p, 'sent')) ? p.sent : [];
      const sent = sortNumbers(times.map(_time).filter((t) => num(t) > 0));
      pairs.push({ a: p.a, b: p.b, sent: sent.slice(-MAX_LIMIT), notice: _notice(get(p, 'notice')) });
    }
  }
  return { max: limit, pairs };
}
const read_pairs = kw(['home'], 0, readPairs, 'read_pairs');

/* Takes the lock; true when held. A lock older than PAIRS_LOCK_STALE was left by a process that died. */
function takeLock(home = null) {
  const lock = pairsPath(home) + LOCK_SUFFIX;
  const end = clock() + PAIRS_LOCK_WAIT;
  for (;;) {
    try {
      makedirs(dirname(lock), 0o700, true);
      fs.mkdirSync(lock);
      return true;
    } catch (e) {
      if (!isOSError(e)) throw e;
      if (e.code !== 'EEXIST') return false;
      let stale = false;
      try {
        if (clock() - fs.statSync(lock).mtimeMs / 1000 > PAIRS_LOCK_STALE) {
          fs.rmdirSync(lock);
          stale = true;
        }
      } catch (e2) {
        if (!isOSError(e2)) throw e2;
      }
      if (stale) continue;
    }
    if (clock() >= end) return false;
    sleep(0.02);
  }
}
const _lock = kw(['home'], 0, takeLock, '_lock');

function dropLock(home = null) {
  try {
    fs.rmdirSync(pairsPath(home) + LOCK_SUFFIX);
  } catch (e) {
    if (!isOSError(e)) throw e;
  }
}
const _unlock = kw(['home'], 0, dropLock, '_unlock');

/* The pairs as of `now`, with the same pruning as Agent Tower's src/messages.js current(). */
function _current(pairs, now) {
  const out = [];
  for (const p of iterOf(pairs)) {
    const sent = iterOf(item(p, 'sent')).filter((t) => num(minus(now, t)) < WINDOW);
    const given = item(p, 'notice');
    const notice = truthy(given) && num(minus(now, item(given, 'at'))) < WINDOW ? given : null;
    if (sent.length || truthy(notice)) out.push({ a: item(p, 'a'), b: item(p, 'b'), sent, notice });
  }
  const last = (p) => pmax(p.sent.length ? p.sent[p.sent.length - 1] : 0, truthy(p.notice) ? item(p.notice, 'at') : 0);
  const keyed = out.map((p) => [num(last(p)), p]);
  keyed.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  return keyed.map((x) => x[1]).slice(-MAX_PAIRS);
}

/* Whether `v` can be a key of a set or a dict; the TypeError Python raised when it cannot. */
function hashable(v) {
  if (Array.isArray(v) || isDict(v)) throw new TypeError(`unhashable type: '${typeName(v)}'`);
  return v;
}

/* {x, y} == {a, b}, for the keys x and y of a pair read from the file, which are strings. */
function sameSet(x, y, a, b) {
  hashable(a);
  hashable(b);
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const one = new Set([x, y]);
  const two = new Set([a, b]);
  return one.size === two.size && [...one].every((k) => two.has(k));
}

/* The name json.dumps gives key `k` of a dict: a string as it is, None, a bool and a number as JSON writes them. */
function jsonKey(k) {
  if (typeof k === 'string') return k;
  if (k === null || k === undefined) return 'null';
  if (typeof k === 'boolean') return k ? 'true' : 'false';
  return json_dumps(k);
}

/* Counts one message from the conversation keyed `a` to the one keyed `b`, unless the two have sent each other the limit
   in the last ten minutes. `titles` gives the two conversations' titles by key, for the refusal record.

   Returns [counted, n, limit, retry_at]. For a refused message, `retry_at` is when the earliest message that keeps the
   pair at its limit turns ten minutes old; otherwise it is null. */
function countMessage(a, b, now_ms = null, home = null, titles = null) {
  const now = now_ms === null ? Date.now() : now_ms;
  const named = isDict(titles) ? titles : {};
  const held = takeLock(home);
  try {
    const d = readPairs(home);
    const pairs = _current(d.pairs, now);
    let entry = null;
    for (const p of pairs) {
      if (sameSet(p.a, p.b, a, b)) {
        entry = p;
        break;
      }
    }
    if (entry === null) {
      entry = { a, b, sent: [], notice: null };
      pairs.push(entry);
    }
    const n = entry.sent.length;
    if (d.max > 0 && n >= d.max) {
      const retry_at = plus(entry.sent[n - d.max], WINDOW);
      if (!truthy(entry.notice)) {
        const said = {};
        for (const k of [a, b]) {
          hashable(k);
          setKey(said, jsonKey(k), cpHead(pyStr(or(typeof k === 'string' ? get(named, k) : null, '')), MAX_TITLE));
        }
        entry.notice = { at: now, n, until: retry_at, from: a, titles: said };
        _write_pairs(home, d.max, pairs);
      }
      return [false, n, d.max, retry_at];
    }
    entry.sent = sortNumbers([...entry.sent, now]).slice(-MAX_LIMIT);
    _write_pairs(home, d.max, pairs);
    return [true, entry.sent.length, d.max, null];
  } finally {
    if (held) dropLock(home);
  }
}
const count_message = kw(['a', 'b', 'now_ms', 'home', 'titles'], 2, countMessage, 'count_message');

function _write_pairs(home, limit, pairs) {
  try {
    write_atomic(pairsPath(home), json_dumps({ format: PAIRS_FORMAT, max: limit, pairs }));
  } catch (e) {
    if (!isOSError(e)) throw e;
  }
}

/* -(-x // n): x divided by n, rounded up. */
const ceilDiv = (x, n) => -Math.floor(-x / n) || 0;

/* How long until `ms` from now, in the same words as Agent Tower's src/messages.js waitWords(). */
function wait_words(ms) {
  const s = Math.max(1, ceilDiv(pyInt(ms), 1000));
  if (s < 60) return `in ${s} second${s === 1 ? '' : 's'}`;
  const m = ceilDiv(s, 60);
  return `in about ${m} minute${m === 1 ? '' : 's'}`;
}

function limit_reason(n, limit, other, wait_ms) {
  const plural = numeric(n) && num(n) === 1 ? '' : 's';
  const when = wait_words(wait_ms);
  return `this conversation and "${pyStr(other)}" have sent each other ${pyD(n)} message${plural} in the last 10 minutes, the most the `
    + `agentTower.messages.maxPerTenMinutes setting allows (now ${pyD(limit)}). They can message each other again ${when}`;
}

/* The text a conversation gets back for its request: message.js prints it, and an agent's own tool can return it. */

function _quote(s) {
  return `"${pyStr(s)}"`;
}

function describe(result, how) {
  const outcome = pget(result, 'outcome');
  const reason = or(get(result, 'reason'), '');
  const title = or(or(get(result, 'title'), get(result, 'to')), 'the conversation');
  const key = or(get(result, 'to'), '');
  const who = truthy(key) ? `${_quote(title)} (${pyStr(key)})` : _quote(title);
  const count = get(result, 'count');
  const limit = get(result, 'max');
  const in_row = isPyInt(count) && isPyInt(limit) && num(count) > 0 && num(limit) > 0
    ? ` That is message ${pyD(count)} of the ${pyD(limit)} the two conversations may send each other in 10 minutes.` : '';
  if (outcome === 'listed') return _listing(result, how);
  if (outcome === 'submitted') return `Sent: ${who} has the message.${in_row}`;
  if (outcome === 'drafted') return `Not sent yet: the message is in the input box of ${who}, and its user decides whether to send it.${in_row}`;
  if (outcome === 'native') {
    return `Not sent: ${who} is reached on ${pyStr(or(get(result, 'channel'), 'its own channel'))}, not through Agent Tower. `
      + `${pyStr(or(get(result, 'instruction'), ''))}`;
  }
  if (outcome === 'uncertain') {
    return `Unclear whether ${who} got the message: ${pyStr(or(reason, 'no outcome came back in time'))}. Do not send it again; check `
      + 'with the user if it matters.';
  }
  if (outcome === 'untaken') {
    return `Not sent: ${pyStr(reason)}. A message needs a VS Code window running Agent Tower and the extension this conversation `
      + 'runs in (Agent Tower itself for a conversation in its chat page), or Agent Tower\'s conversation host '
      + 'running this conversation in the background.';
  }
  if (outcome === 'unclear') return `Unclear whether it was sent: ${pyStr(reason)}. Do not send it again.`;
  return `Not sent: ${pyStr(or(reason, 'the request failed'))}.${pyStr(or(get(result, 'why'), ''))}`;
}

function _listing(result, how) {
  const found = iterOf(or(pget(result, 'conversations'), [])).filter((c) => isDict(c) && truthy(get(c, 'key')));
  if (!found.length) return 'No other conversation on this machine can be messaged now.';
  const lines = [`Other conversations on this machine (${found.length}):`];
  for (const c of found) {
    const head = `- ${_quote(or(get(c, 'title'), c.key))} (${pyStr(c.key)}), ${pyStr(or(get(c, 'agent'), 'another agent'))}`;
    const channel = or(get(c, 'channel'), '');
    if (channel === 'agent-tower') {
      let where;
      if (truthy(get(c, 'open'))) where = 'open in a VS Code window';
      else if (truthy(get(c, 'background'))) where = "running in Agent Tower's background process, not open in a VS Code window";
      else where = 'not seen open in a VS Code window, so a message may not reach it';
      lines.push(`${head}, ${where}: send with ${pyPercent(how, c.key)}`);
    } else if (truthy(channel)) {
      const instruction = get(c, 'instruction');
      lines.push(`${head}: ${truthy(instruction) ? pyStr(instruction) : pyPercent('send on %s', channel)}`);
    } else {
      lines.push(`${head}: cannot be messaged (${pyStr(or(get(c, 'reason'), 'no way to reach it'))})`);
    }
  }
  const limit = get(result, 'max');
  if (isPyInt(limit) && num(limit) > 0) {
    // A blank line keeps the closing note out of the last item when a page renders the list as Markdown.
    lines.push('');
    lines.push(`Two conversations may send each other at most ${pyD(limit)} messages in any 10 minutes.`);
  }
  return lines.join('\n');
}

module.exports = {
  A, LOCK_SUFFIX, SESSION_NAME, refused_write, write_atomic,
  PREFIX, MIDDLE, SUFFIX, MAX_TITLE, MAX_ID, MAX_TEXT, SOURCE, MARKS, _breaks, _usable_session, _plain, clean_title,
  first_line, compose, parse_line, message_from, is_message, messages_in, MESSAGES_DIR, PAIRS_FILE, FORMAT, KEY,
  MESSAGE_WAIT, MESSAGE_CLAIMED_WAIT, MESSAGE_LIVE_WAIT, MESSAGE_POLL, ATTENTION_DIR, ATTENTION_STALE, HOST_DIR,
  shared_home, messages_dir, _read_json, host_record, taker_runs, _answer, request_message, PAIRS_FORMAT, DEFAULT_MAX,
  MAX_LIMIT, WINDOW, PAIRS_LOCK_STALE, PAIRS_LOCK_WAIT, MAX_PAIRS, _pairs_path, _time, _notice, read_pairs, _lock,
  _unlock, _current, count_message, _write_pairs, wait_words, limit_reason, _quote, describe, _listing,
};
