// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/plan_common.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Everything plan_path.js gives the hooks that is the same for every agent; plan_agent.js holds what differs.
 *
 * This module requires plan_agent when it loads, and plan_agent requires nothing of this module until one of its
 * functions is called, so the two can be required in either order.
 *
 * It does what plan_common.py does, with these pieces of Python written out below:
 *   - A function whose parameters have defaults takes them in order, or by name in an options object given last; a last
 *     argument is that object when it is a plain object with at least one key and every key is a parameter name. A
 *     call that fits none of the parameters raises the TypeError Python raised for it.
 *   - White space is what str.isspace() takes for white space (strip(), split()); lengths and slices of text count code
 *     points; str() and repr() of a value are Python's.
 *   - Paths are put together as os.path does (posixpath, or ntpath on Windows), without the clean-up of Node's path.
 *   - A file is read as open(path, encoding="utf-8") reads it: strict UTF-8, its BOM kept, \r\n and \r read as \n; and
 *     JSON as json.load reads it, NaN and Infinity included. A file is written with os.linesep for each \n, and text that
 *     holds a lone surrogate is refused as Python's UTF-8 codec refuses it.
 *   - An error of the file system is raised, and handed to plan_lock()'s on_error, as Node's own error (its code, errno,
 *     path and dest), which a caller words as Python did; where this module words one itself, it gives Python's words
 *     (OSError below).
 *   - A pattern in Python's syntax that uses \s, \d, \w or \b, or comes from a setting, is compiled by py_compile(),
 *     which gives those their Unicode meaning and $ its meaning before a final newline. A pattern of ASCII classes only
 *     keeps Python's source; one that ends in $ is applied through match_end() wherever the text can end in a newline.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const nodePath = require('path');
const { PyFloat, py_float, json_dumps, match, search, shlex_quote, isoformat, sleep } = require('./pycompat');
const claude_data = require('./claude_data');
const A = require('./plan_agent');
const source_ids = require('./source_ids');
const textWidth = require('./text-width');

const { canonical_key, canonical_source } = source_ids;
const WINDOWS = process.platform === 'win32';

/* ── Python's reading of values ── */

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
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/* Whether dict `d` has `key` of its own. */
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key) on a dict: its value at `key`, or null. */
const get = (d, key) => (has(d, key) && d[key] !== undefined ? d[key] : null);
/* d.get(key), raising what Python raised when `d` is not a dict. */
function pget(d, key) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return get(d, key);
}
/* Whether `v` is an int or a float (not a bool), and its value. */
const isNumber = (v) => typeof v === 'number' || v instanceof PyFloat;
const num = (v) => (v instanceof PyFloat ? v.value : v);

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* The characters str.isspace() is true of, which strip() and split() take away and re's \s matches. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
const SPACE_CLASS = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const isSpace = (c) => c.length === 1 && SPACE.includes(c);

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && isSpace(s[i])) i += 1;
  while (j > i && isSpace(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* s.split(). */
function split(s) {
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

/* " ".join(s.split()). */
const collapse = (s) => split(s).join(' ');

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

/* Two strings compared as Python compares them, code point by code point. */
function cpCompare(a, b) {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const d = x[i].codePointAt(0) - y[i].codePointAt(0);
    if (d) return d;
  }
  return x.length - y.length;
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
  if (v instanceof Error) return v.message;
  return String(v);
}

/* str() of a value json.load can give. */
const pyStr = (v) => (typeof v === 'string' ? v : v instanceof Error ? v.message : pyRepr(v));

/* int() of a number. */
function pyInt(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const t = strip(v).replace(/_/g, '');
    if (!/^[+-]?\d+$/.test(t)) throw pyError('ValueError', `invalid literal for int() with base 10: ${reprStr(v)}`);
    return Number(t);
  }
  const n = num(v);
  if (typeof n !== 'number') throw new TypeError(`int() argument must be a string, a bytes-like object or a number, not '${typeName(v)}'`);
  if (Number.isNaN(n)) throw pyError('ValueError', 'cannot convert float NaN to integer');
  if (!Number.isFinite(n)) throw pyError('OverflowError', 'cannot convert float infinity to integer');
  return Math.trunc(n) || 0;
}

/* "%g" % n. */
function pyG(n) {
  if (Number.isInteger(n) && Math.abs(n) < 1e6) return Object.is(n, -0) ? '-0' : String(n);
  const s = Number(n).toPrecision(6);
  if (!s.includes('e')) return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
  const [m, e] = s.split('e');
  const x = Number(e);
  return `${m.includes('.') ? m.replace(/\.?0+$/, '') : m}e${x < 0 ? '-' : '+'}${String(Math.abs(x)).padStart(2, '0')}`;
}

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound as Python binds them: in order, then by name from a last options object. A parameter not given is undefined,
   so that its default applies. */
function bind(fn, names, required, given) {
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

/* `impl` taking its parameters `names` in order or by name, as bind() binds them. */
function kw(names, required, impl) {
  const fn = (...given) => impl(...bind(impl.name, names, required, given));
  Object.defineProperty(fn, 'name', { value: impl.name });
  return fn;
}

/* ── The command line (sys.argv[1:]) ── */

/* The arguments after the program, as Python's sys.argv[1:] has them: after the script's path when Node runs a script,
   after the program when it runs code given with -e (as python -c leaves '-c' in sys.argv[0]). */
const argv = () => (require.main ? process.argv.slice(2) : process.argv.slice(1));

/* ── os.path ── */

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
const basename = (p) => splitPath(fspath(p))[1];

/* os.path.splitext(p): [root, ext], ext from the last dot of the last part when that part is not all dots before it. */
function splitext(p) {
  const s = fspath(p);
  const sepIndex = WINDOWS ? Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) : s.lastIndexOf('/');
  const dotIndex = s.lastIndexOf('.');
  if (dotIndex > sepIndex) {
    for (let i = sepIndex + 1; i < dotIndex; i += 1) if (s[i] !== '.') return [s.slice(0, dotIndex), s.slice(dotIndex)];
  }
  return [s, ''];
}

/* os.path.isabs(s). */
function isabs(s) {
  const t = fspath(s);
  if (!WINDOWS) return t.startsWith('/');
  if (t.replace(/\//g, '\\').startsWith('\\\\?\\')) return true;
  const rest = splitdrive(t)[1];
  return rest.length > 0 && SEPS.includes(rest[0]);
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

function statOf(p) {
  try { return fs.statSync(p); } catch (_) { return null; }
}
const exists = (p) => statOf(p) !== null;
const isdir = (p) => { const st = statOf(p); return Boolean(st && st.isDirectory()); };
const isfile = (p) => { const st = statOf(p); return Boolean(st && st.isFile()); };

/* ── OSError ── */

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
/* The subclass of OSError Python raises for an error code. */
const OS_CLASSES = {
  EAGAIN: 'BlockingIOError', EALREADY: 'BlockingIOError', EWOULDBLOCK: 'BlockingIOError', EINPROGRESS: 'BlockingIOError',
  ECHILD: 'ChildProcessError', EPIPE: 'BrokenPipeError', ESHUTDOWN: 'BrokenPipeError',
  ECONNABORTED: 'ConnectionAbortedError', ECONNREFUSED: 'ConnectionRefusedError', ECONNRESET: 'ConnectionResetError',
  EEXIST: 'FileExistsError', ENOENT: 'FileNotFoundError', EISDIR: 'IsADirectoryError', ENOTDIR: 'NotADirectoryError',
  EINTR: 'InterruptedError', EACCES: 'PermissionError', EPERM: 'PermissionError', ESRCH: 'ProcessLookupError',
  ETIMEDOUT: 'TimeoutError',
};

/* An error of the file system as Python words it: `name` the subclass of OSError (FileNotFoundError, PermissionError,
   ...), `errno` and `strerror` the C library's, `filename` and `filename2` the paths, and the message str() gives:
   "[Errno 2] No such file or directory: 'path'". `code` is Node's name for the error. */
class OSError extends Error {
  constructor(code, errno, strerror, filename = null, filename2 = null) {
    let text = `[Errno ${errno}] ${strerror}`;
    if (filename !== null && filename2 !== null) text += `: ${pyRepr(filename)} -> ${pyRepr(filename2)}`;
    else if (filename !== null) text += `: ${pyRepr(filename)}`;
    super(text);
    this.name = OS_CLASSES[code] || 'OSError';
    this.code = code;
    this.errno = errno;
    this.strerror = strerror;
    this.filename = filename;
    this.filename2 = filename2;
  }
}

/* Whether `e` is an error of the file system, Node's or OSError. */
const isOSError = (e) => e instanceof OSError || (!!e && typeof e.code === 'string' && typeof e.errno === 'number'
  && Object.prototype.hasOwnProperty.call(os.constants.errno, e.code));

/* Python's words for `e`, an error Node's fs raised, as OSError; anything else unchanged. */
function oserror(e) {
  if (e instanceof OSError || !isOSError(e)) return e;
  const darwin = process.platform === 'darwin' ? STRERROR_DARWIN[e.code] : undefined;
  const said = /^[A-Z0-9_]+: ([^,]*)/.exec(String(e.message));
  const words = darwin || STRERROR[e.code] || (said ? said[1].charAt(0).toUpperCase() + said[1].slice(1) : e.code);
  const out = new OSError(e.code, os.constants.errno[e.code], words, typeof e.path === 'string' ? e.path : null,
    typeof e.dest === 'string' ? e.dest : null);
  out.syscall = e.syscall;
  return out;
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

/* ── Reading and writing files ── */

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* `buf` as Python's strict UTF-8 codec reads it, its BOM kept. */
function decodeUtf8(buf) {
  try {
    return UTF8.decode(buf);
  } catch (_) {
    throw pyError('UnicodeDecodeError', "'utf-8' codec can't decode the bytes: invalid utf-8");
  }
}

/* open(path, encoding="utf-8").read(): strict UTF-8, \r\n and \r read as \n. */
function readText(path) {
  return decodeUtf8(fs.readFileSync(fspath(path))).replace(/\r\n?/g, '\n');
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
    return py_float(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data', i);
  return got;
}

/* json.load(open(path, encoding="utf-8")). */
const readJson = (path) => jsonLoads(readText(path));

/* The error Python's UTF-8 codec raises for `text` when it holds a lone surrogate (the first run of them), or null. */
function surrogateError(text) {
  const chars = [...text];
  const lone = (ch) => { const c = ch.codePointAt(0); return c >= 0xd800 && c <= 0xdfff; };
  for (let i = 0; i < chars.length; i += 1) {
    if (!lone(chars[i])) continue;
    let end = i + 1;
    while (end < chars.length && lone(chars[end])) end += 1;
    return pyError('UnicodeEncodeError', end === i + 1
      ? `'utf-8' codec can't encode character '\\u${hex(chars[i].codePointAt(0), 4)}' in position ${i}: surrogates not allowed`
      : `'utf-8' codec can't encode characters in position ${i}-${end - 1}: surrogates not allowed`);
  }
  return null;
}

/* What open(path, "w", encoding="utf-8").write(text) puts in the file: UTF-8, each \n as os.linesep. */
function encodeText(text) {
  if (typeof text !== 'string') throw new TypeError(`write() argument must be str, not ${typeName(text)}`);
  const bad = surrogateError(text);
  if (bad) throw bad;
  return Buffer.from(WINDOWS ? text.replace(/\n/g, '\r\n') : text, 'utf8');
}

/* re.match(re, text) for a pattern that ends in $: also a match of `text` without the one newline that ends it, as
   Python's $ matches there too; its groups leave the newline out. */
function match_end(re, text) {
  return match(re, text) || (typeof text === 'string' && text.endsWith('\n') ? match(re, text.slice(0, -1)) : null);
}

/* ── Patterns in Python's syntax ── */

/* What Python raises for a pattern it cannot compile. */
const reError = (why) => pyError('error', why);
const WORD_CLASS = '\\p{L}\\p{N}_';
const SYNTAX = '^$\\.*+?()[]{}|/';
const compiled = new Map();

/**
 * re.compile(pattern, flags): a RegExp that matches what Python's pattern matches. `flags` is a string of Python's
 * letters: "i" (IGNORECASE), "s" (DOTALL), "m" (MULTILINE), "a" (ASCII), "x" (VERBOSE); the pattern's own (?aimsux)
 * count too.
 * \d, \s, \w and \b take their Unicode meaning (str.isspace() for \s, letters, digits and _ for \w), . leaves out only
 * \n, $ also matches before a newline that ends the text, (?P<name>...) and (?P=name) name groups, and {,n} and a
 * brace that is no repeat read as Python reads them. Raises error, as re.error, for what neither can read, and for
 * what this does not take: flags for part of a pattern, conditional groups, \S and \W in a class, and \D in a class
 * under ASCII.
 */
function py_compile(pattern, flags = '') {
  if (pattern instanceof RegExp) return pattern;
  if (typeof pattern !== 'string') throw new TypeError('first argument must be string or compiled pattern');
  const key = `${flags}\u0000${pattern}`;
  let got = compiled.get(key);
  if (!got) {
    got = translate(pattern, flags);
    compiled.set(key, got);
  }
  return got;
}

function translate(pattern, given) {
  const p = [...pattern];
  const n = p.length;
  const flags = new Set(given);
  for (let i = 0, inClass = false; i < n; i += 1) {
    const c = p[i];
    if (c === '\\') { i += 1; continue; }
    if (inClass) { if (c === ']') inClass = false; continue; }
    if (c === '[') {
      inClass = true;
      if (p[i + 1] === '^') i += 1;
      if (p[i + 1] === ']') i += 1;
      continue;
    }
    if (c === '(' && p[i + 1] === '?') {
      let j = i + 2;
      let f = '';
      while (j < n && 'aiLmsux'.includes(p[j])) { f += p[j]; j += 1; }
      if (f && p[j] === ')') for (const x of f) flags.add(x);
    }
  }
  if (flags.has('L')) throw reError('cannot use LOCALE flag with a str pattern');
  const verbose = flags.has('x');
  const ascii = flags.has('a');
  const W = ascii ? 'A-Za-z0-9_' : WORD_CLASS;
  const S = ascii ? ' \\t\\n\\r\\f\\v' : SPACE_CLASS;
  const word = `[${W}]`;
  const literal = (ch, inClass) => (inClass ? ('^-]\\['.includes(ch) ? `\\${ch}` : ch) : SYNTAX.includes(ch) ? `\\${ch}` : ch);
  const isHex = (s) => /^[0-9a-fA-F]+$/.test(s);
  const isOct = (ch) => ch !== undefined && ch >= '0' && ch <= '7';
  const point = (v) => {
    if (v > 0x10ffff) throw reError('bad escape');
    return `\\u{${v.toString(16)}}`;
  };

  /* The escape at p[i] ('\\'): [what it is in JavaScript, the index after it]. */
  const escape = (i, inClass) => {
    const c = p[i + 1];
    if (c === undefined) throw reError('bad escape (end of pattern)');
    const after = i + 2;
    const only = (text) => {
      if (inClass) throw reError(`bad escape \\${c}`);
      return [text, after];
    };
    switch (c) {
      case 'd': return [inClass ? (ascii ? '0-9' : '\\p{Nd}') : ascii ? '[0-9]' : '\\p{Nd}', after];
      case 'D':
        if (inClass && ascii) throw reError('\\D in a class is not read here');
        return [ascii ? '[^0-9]' : '\\P{Nd}', after];
      case 's': return [inClass ? S : `[${S}]`, after];
      case 'w': return [inClass ? W : word, after];
      case 'S':
      case 'W':
        if (inClass) throw reError(`\\${c} in a class is not read here`);
        return [`[^${c === 'S' ? S : W}]`, after];
      case 'b': return inClass ? ['\\x08', after] : [`(?:(?<=${word})(?!${word})|(?<!${word})(?=${word}))`, after];
      case 'B': return only(`(?:(?<=${word})(?=${word})|(?<!${word})(?!${word}))`);
      case 'A': return only('(?<![\\s\\S])');
      case 'Z': return only('(?![\\s\\S])');
      case 'a': return ['\\x07', after];
      case 'f': case 'n': case 'r': case 't': case 'v': return [`\\${c}`, after];
      case 'x': {
        const h = p.slice(i + 2, i + 4).join('');
        if (h.length < 2 || !isHex(h)) throw reError(`incomplete escape \\x${h}`);
        return [point(parseInt(h, 16)), i + 4];
      }
      case 'u':
      case 'U': {
        const len = c === 'u' ? 4 : 8;
        const h = p.slice(i + 2, i + 2 + len).join('');
        if (h.length < len || !isHex(h)) throw reError(`incomplete escape \\${c}${h}`);
        return [point(parseInt(h, 16)), i + 2 + len];
      }
      case '0': {
        let j = i + 2;
        let digits = '';
        while (digits.length < 2 && isOct(p[j])) { digits += p[j]; j += 1; }
        return [point(parseInt(digits || '0', 8)), j];
      }
      default:
        break;
    }
    if (c >= '1' && c <= '9') {
      if (isOct(c) && isOct(p[i + 2]) && isOct(p[i + 3])) {
        const v = parseInt(c + p[i + 2] + p[i + 3], 8);
        if (v > 0o377) throw reError(`octal escape value \\${c}${p[i + 2]}${p[i + 3]} outside of range 0-0o377`);
        return [point(v), i + 4];
      }
      if (inClass) throw reError(`bad escape \\${c}`);
      let j = i + 2;
      let digits = c;
      if (p[j] >= '0' && p[j] <= '9') { digits += p[j]; j += 1; }
      return [`\\${digits}`, j];
    }
    if (/^[A-Za-z0-9]$/.test(c)) throw reError(`bad escape \\${c}`);
    return [literal(c, inClass), after];
  };

  let out = '';
  let i = 0;
  while (i < n) {
    const c = p[i];
    if (verbose && ' \t\n\r\v\f'.includes(c)) { i += 1; continue; }
    if (verbose && c === '#') {
      while (i < n && p[i] !== '\n') i += 1;
      continue;
    }
    if (c === '\\') {
      const [text, next] = escape(i, false);
      out += text;
      i = next;
      continue;
    }
    if (c === '[') {
      out += '[';
      i += 1;
      if (p[i] === '^') { out += '^'; i += 1; }
      if (p[i] === ']') { out += '\\]'; i += 1; }
      while (i < n && p[i] !== ']') {
        if (p[i] === '\\') {
          const [text, next] = escape(i, true);
          out += text;
          i = next;
        } else {
          out += p[i] === '-' ? '-' : literal(p[i], true);
          i += 1;
        }
      }
      if (i >= n) throw reError('unterminated character set');
      out += ']';
      i += 1;
      continue;
    }
    if (c === '(') {
      if (p[i + 1] !== '?') { out += '('; i += 1; continue; }
      const next = p[i + 2];
      if (next === 'P' && p[i + 3] === '<') {
        const end = p.indexOf('>', i + 4);
        if (end < 0) throw reError('missing >, unterminated name');
        out += `(?<${p.slice(i + 4, end).join('')}>`;
        i = end + 1;
      } else if (next === 'P' && p[i + 3] === '=') {
        const end = p.indexOf(')', i + 4);
        if (end < 0) throw reError('missing ), unterminated name');
        out += `\\k<${p.slice(i + 4, end).join('')}>`;
        i = end + 1;
      } else if (next === ':' || next === '=' || next === '!') {
        out += `(?${next}`;
        i += 3;
      } else if (next === '<' && (p[i + 3] === '=' || p[i + 3] === '!')) {
        out += `(?<${p[i + 3]}`;
        i += 4;
      } else if (next === '#') {
        const end = p.indexOf(')', i + 3);
        if (end < 0) throw reError('missing ), unterminated comment');
        i = end + 1;
      } else {
        let j = i + 2;
        while (j < n && 'aiLmsux'.includes(p[j])) j += 1;
        if (j === i + 2 || p[j] !== ')') throw reError(`unknown extension ?${next === undefined ? '' : next}`);
        i = j + 1;
      }
      continue;
    }
    if (c === '.') { out += flags.has('s') ? '[\\s\\S]' : '[^\\n]'; i += 1; continue; }
    if (c === '^') { out += flags.has('m') ? '(?<![^\\n])' : '^'; i += 1; continue; }
    if (c === '$') { out += flags.has('m') ? '(?![^\\n])' : '(?=\\n?$)'; i += 1; continue; }
    if (c === '{') {
      let j = i + 1;
      let lo = '';
      let hi = '';
      let comma = false;
      while (p[j] >= '0' && p[j] <= '9') { lo += p[j]; j += 1; }
      if (p[j] === ',') {
        comma = true;
        j += 1;
        while (p[j] >= '0' && p[j] <= '9') { hi += p[j]; j += 1; }
      } else hi = lo;
      if (p[i + 1] === '}' || p[j] !== '}') { out += '\\{'; i += 1; continue; }
      const min = lo === '' ? 0 : Number(lo);
      if (hi !== '' && Number(hi) < min) throw reError('min repeat greater than max repeat');
      out += comma ? `{${min},${hi}}` : `{${min}}`;
      i = j + 1;
      continue;
    }
    if (c === '}' || c === ']') { out += `\\${c}`; i += 1; continue; }
    out += '*+?|)'.includes(c) ? c : literal(c, false);
    i += 1;
  }
  try {
    return new RegExp(out, `u${flags.has('i') ? 'i' : ''}`);
  } catch (e) {
    throw reError(e.message);
  }
}

/* ── The plan module ── */

// The states a row can be in, in the order a row usually passes through them. The extension's view keeps the same list
// (STATES in src/workplan.js) and the skill tabulates it; test/check.js holds the three together.
const STATES = ['discussing', 'todo', 'doing', 'waiting', 'parked', 'done', 'dropped'];
// The ones that still need something done.
const OPEN_STATES = ['discussing', 'todo', 'doing', 'waiting', 'parked'];
const CLOSED_STATES = ['done', 'dropped'];

// Who a held-up row waits on, in the row's `waitingOn` field. A `waiting` row must say; a `discussing` row may say
// `user` when the conversation has put a decision to them. The extension keeps the same list (WAITING_ON in
// src/workplan.js) and the skill tabulates it.
const WAITING_ON = ['user', 'build', 'someone', 'session', 'other'];
// The states a row can say it is waiting on someone in.
const HELD_STATES = ['waiting', 'discussing'];

// A `waiting` row's `awaits` field names the conversation or row it waits for: {"session": KEY, "title": TITLE} on a row
// waiting on "session", or {"row": NUMBER} on a row waiting on "other", NUMBER being a row of the same plan. KEY is a
// Claude Code session id in lower case or "<source id>:<session id>" (docs/protocol.md, Conversation keys); TITLE is the
// conversation's title when the row was written, so that the row can still name a conversation that has gone. The
// extension reads the same shapes (awaitsOf in src/workplan.js). AWAITS_ON gives the waitingOn each form goes with.
const AWAITS_ON = { session: 'session', row: 'other' };
const MAX_AWAITS_TITLE = 200;
const CLAUDE_KEY = /^[0-9a-f][0-9a-f-]{7,}$/;
const OTHER_KEY = /^([a-z0-9][a-z0-9-]{0,63}):([A-Za-z0-9][A-Za-z0-9_-]{0,199})$/;
const ROW_NUMBER = /^[1-9][0-9]{0,5}(?:\.[1-9][0-9]{0,5}){0,7}$/;
const CLAUDE_SOURCE = 'claude-code';

/* `text` as a conversation key, or "" when it is none. A Claude Code id is read in lower case, with or without
   "claude-code:" in front of it. */
function conversation_key(text) {
  let s = strip(pyStr(or(text, '')));
  const m = match(OTHER_KEY, s);
  if (m && m[1] !== CLAUDE_SOURCE) return canonical_key(s);
  s = (m ? m[2] : s).toLowerCase();
  return match(CLAUDE_KEY, s) ? s : '';
}

/* [source id, session id] of a key conversation_key() gave. */
function key_parts(key) {
  const m = match_end(OTHER_KEY, key);
  return m ? [m[1], m[2]] : [CLAUDE_SOURCE, key];
}

/* The key of the conversation whose plan is at `plan`. */
function own_key(plan) {
  const session = splitext(basename(plan))[0];
  return A.SOURCE_ID === CLAUDE_SOURCE ? session.toLowerCase() : `${A.SOURCE_ID}:${session}`;
}

/* A row's `awaits` as ["session", key, title] or ["row", number, ""], or null when it has neither shape. */
function awaits_of(node) {
  const got = isDict(node) ? get(node, 'awaits') : null;
  if (!isDict(got)) return null;
  if (typeof get(got, 'row') === 'string' && match_end(ROW_NUMBER, got.row)) return ['row', got.row, ''];
  const key = typeof get(got, 'session') === 'string' ? conversation_key(got.session) : '';
  if (!key) return null;
  const title = typeof get(got, 'title') === 'string' ? collapse(got.title) : '';
  return ['session', key, cpLength(title) <= MAX_AWAITS_TITLE ? title : ''];
}

// A row waiting on the user carries the one question they have to answer, in `question`, on one line. Long enough for
// a real question and short enough to read in a list of them across conversations.
const MAX_QUESTION_CHARS = 200;
// A row carries one question; questions_in counts question marks, ASCII or full-width. Written from a string, so that
// its source holds the character itself, as the pattern Python compiles does.
const QUESTION_MARK = new RegExp('[?\uff1f]');
const QUESTION_MARKS = new RegExp(QUESTION_MARK.source, 'g');

function questions_in(text) {
  const t = or(text, '');
  if (typeof t !== 'string') throw new TypeError('expected string or bytes-like object');
  return (t.match(QUESTION_MARKS) || []).length;
}

/* The plugin's data directory: the hook's first argument, else the first environment variable the agent sets for it,
   else the agent's directory spelled out (plan_agent.FALLBACK). */
function data_dir() {
  const args = argv();
  const given = args.length > 0 ? args[0] : '';
  for (const value of [given, ...A.DATA_ENV.map((name) => (process.env[name] !== undefined ? process.env[name] : ''))]) {
    // An unexpanded placeholder arrives as its own literal text, which would otherwise become a directory of that
    // name.
    if (value && !value.includes('$') && isabs(value)) return value;
  }
  return A.FALLBACK;
}

/*
 * What the VS Code extension writes here for the hooks to read, and what it means when it is absent.
 *
 * The hooks are separate processes started by the agent, so they cannot read editor settings. The extension writes the
 * few numbers that are worth changing into this one file instead, which keeps the editor's own settings UI as the
 * single place a person edits them.
 *
 * Absent is the ordinary case rather than an error: this plugin is meant to work on its own, with or without that
 * extension, so every value here has a default that holds by itself.
 */
const SETTINGS_FILE = 'config.json';
const DEFAULTS = {
  // Off means the work plan does nothing at all: no rows in front of the model, no reminder at the end of a turn, and a
  // write to the plan refused rather than quietly kept up. Hiding the view alone would be the worst of both - the
  // whole cost still paid every turn, with nothing to show for it.
  enabled: true,
  // How many things a turn has to have CHANGED before it owes the plan anything - asked by the reminder at the end of a
  // turn, and by the one that speaks when a turn starts working with nothing marked `doing`. Tool calls are the wrong
  // measure: reading, grepping and measuring are all tool calls, so a turn spent explaining or investigating would trip
  // the same threshold as a turn that finished three tasks. The reminder is a backstop; what maintains a plan is having
  // it in front of the model every turn.
  nudgeMinChanges: 2,
  // How many tool calls a turn makes, besides the plan's own, before the reminder that work has started with nothing
  // marked `doing` speaks, whether or not those calls changed anything. That reminder asks a different question from
  // the one at the end of a turn: not whether the plan is owed an entry, but whether the tree shows what is being
  // worked on right now, and the injection counts looking into something as work to mark. So reading and searching
  // count here, and nudgeMinChanges still lets two changes in a turn's first batch be enough on their own.
  remindMinCalls: 3,
  // What a turn has to cost, in tool calls, before a conversation with no plan at all is told it could keep one. Only
  // a turn long enough to have needed a plan should draw the offer; a lower value would also reach conversations with
  // no use for one.
  offerMinToolCalls: 25,
  // How many times the user has to have spoken first. A plan is for a conversation that branches, and a session handed
  // one task and left to do it cannot branch. Such a worker counts one user turn, so a threshold of three keeps it from
  // being offered a plan. A conversation the user keeps steering reaches three within a few messages.
  offerMinTurns: 3,
  // A regular expression for the conversation's latest reply. When it matches, the two hooks around a compaction say
  // nothing. It is for a conversation that relays another model's replies word for word: an instruction injected there
  // is either relayed to a model that cannot act on it or obeyed by breaking the relay. Empty matches nothing.
  quietWhenReplyMatches: '',
  // Whether the model is told the time zone the user reads the panel in when it differs from this machine's
  // (tell-time-zone.js). Separate from `enabled`: it has nothing to do with the plan.
  tellTimeZone: true,
  // Whether the model is told that the panel shows images in its replies, and how to write them
  // (tell-reply-images.js). Off unless the extension writes it on, which it does only while its own option for images
  // in replies is on and its panel really draws them, so a model is never told to write image links nothing will show.
  replyImages: false,
  // Whether the Stop hook asks the agent for the brief (see BRIEF_WIDTH below) and the injected block shows it. The
  // two commands that write it work either way.
  brief: true,
  // Whether the conversation may register the files, folders and worktrees it made for Agent Tower to offer to remove
  // with it (resources.js). Reading and dropping registrations work either way.
  resources: true,
  // Whether the conversation is offered the tools that ask Agent Tower for a scheduled task, a prompt sent to it at
  // the times it names (scheduling.js). Off unless the extension says so: a task waits for the user's approval in a
  // view that only scheduled tasks being on shows.
  scheduleTools: false,
  // In which conversations the model is told it can search the skills here (tell-skill-search.js): "on" in all of
  // them, "off" in none, "auto" only where the skill list (SKILLS_SUFFIX below) says the agent's own listing leaves
  // skills out or cuts their descriptions.
  skillSearch: 'auto',
};
const SKILL_SEARCH_VALUES = ['auto', 'on', 'off'];
// Settings only one agent's hooks read, with their defaults.
Object.assign(DEFAULTS, A.EXTRA_DEFAULTS);

/* Whether the extension that installed this plugin has been uninstalled from every editor that wrote here.

   Each editor lists its own global storage directory in extensionMarkers, and the editor deletes that directory when
   it uninstalls the extension, not when it updates it. Settings that list none say nothing about it, as with a plugin
   set up by hand. */
function extension_gone(given) {
  const markers = isDict(given) ? get(given, 'extensionMarkers') : null;
  const named = Array.isArray(markers) ? markers.filter((m) => typeof m === 'string' && isabs(m)) : [];
  return named.length > 0 && !named.some((m) => isdir(m));
}

/* The numbers above, with anything the extension wrote on top. A bad value is ignored rather than fatal.

   `directory` is for a caller that is not a hook and so is not handed the data directory as its first argument: the
   command that changes a row is given the plan's own path, and the plan sits in that directory. */
const settings = kw(['directory'], 0, function settings(directory = null) {
  const out = { ...DEFAULTS };
  let given;
  try {
    given = readJson(join(truthy(directory) ? directory : data_dir(), SETTINGS_FILE));
  } catch (_) {
    return out;
  }
  if (extension_gone(given)) {
    for (const key of ['enabled', 'tellTimeZone', 'replyImages']) out[key] = false;
    out.skillSearch = 'off';
    return out;
  }
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = isDict(given) ? get(given, key) : null;
    // Checked against the default's own type: a number where a flag belongs, or the other way round, is a mistake
    // rather than an instruction, and the default is the safer of the two readings.
    if (typeof fallback === 'boolean') {
      if (typeof value === 'boolean') out[key] = value;
      continue;
    }
    if (typeof fallback === 'string') {
      if (typeof value === 'string' && (key !== 'skillSearch' || SKILL_SEARCH_VALUES.includes(value))) out[key] = value;
      continue;
    }
    if (Array.isArray(fallback)) {
      if (Array.isArray(value) && value.every((v) => typeof v === 'string')) out[key] = [...value];
      continue;
    }
    if (!isNumber(value)) continue;
    if (num(value) >= 1) out[key] = pyInt(value);
  }
  return out;
});

/*
 * How long a row's description may be, and the one test of it.
 *
 * The view cuts a description at this length, the guard refuses a write past it, and the row command refuses to set one
 * past it. Kept the same as MAX_DETAIL_LINES and MAX_DETAIL_CHARS in the extension's src/workplan.js and as the numbers
 * the skill quotes; test/check.js asserts they are equal - a gate that refuses at one length while the view cuts at
 * another would be a gate nobody could satisfy.
 */
const MAX_DETAIL_LINES = 12;
const MAX_DETAIL_CHARS = 900;

/* How a description breaks the limit, or null. Mirrors detail() in Agent Tower's src/workplan.js.

   The character count is taken over the lines that would survive, not over the whole value, because that is what the
   view measures after dropping the rest - counting the whole thing would refuse a description the view shows in full. */
function detail_over(value) {
  const lines = strip(pyStr(value)).split('\n');
  const kept = lines.slice(0, MAX_DETAIL_LINES).join('\n');
  if (lines.length > MAX_DETAIL_LINES) return `${lines.length} lines`;
  const chars = cpLength(kept);
  if (chars > MAX_DETAIL_CHARS) return `${chars} characters`;
  return null;
}

/*
 * The conversation's brief: the plan file's top-level `brief`, written by the agent and shown in Agent Tower's
 * Conversations view when the conversation's row is clicked.
 *
 *   "brief": {"summary": TEXT, "summaryAt": TIME, "status": {"doing": TEXT, "progress": TEXT, "next": TEXT},
 *             "statusAt": TIME}
 *
 * Each part is limited by width rather than by characters, so that a limit allows about as much text in Chinese as in
 * English: a wide character (an ideograph, kana, a full-width form) counts 2, any other 1. A part over its limit is
 * refused, not cut, and the agent shortens it.
 */
const BRIEF_WIDTH = { summary: 400, doing: 80, progress: 100, next: 60 };
const STATUS_PARTS = ['doing', 'progress', 'next'];

/* The width of `text`: 2 for each code point whose East Asian Width is W or F, 1 for any other (text-width.js, whose
   table the extensions count titles with). */
function width(text) {
  return textWidth.width(pyStr(text));
}

/* The brief of a parsed plan, with its times in epoch seconds. A part missing or of the wrong type is left out. */
function brief_of(plan) {
  let raw = isDict(plan) ? get(plan, 'brief') : null;
  raw = isDict(raw) ? raw : {};
  const summary = typeof get(raw, 'summary') === 'string' ? raw.summary : '';
  const given = isDict(get(raw, 'status')) ? raw.status : {};
  const status = {};
  for (const k of STATUS_PARTS) if (typeof get(given, k) === 'string' && strip(given[k])) status[k] = given[k];
  return { summary: strip(summary), summaryAt: epoch(get(raw, 'summaryAt')), summaryStamp: get(raw, 'summaryAt'), status,
    statusAt: epoch(get(raw, 'statusAt')) };
}

/*
 * Reading the end of a transcript, once per hook run, shared by every lookup in that run.
 *
 * The agent hands every hook `transcript_path`: one JSON object per line, in the agent's own shape, which plan_agent
 * reads. Transcripts run to hundreds of megabytes and everything needed here is near the end, so a run reads backwards
 * only as far as its lookups need.
 */
const TAIL_START = 64 * 1024; // first window tried when reading back
const TAIL_MAX = 1024 * 1024; // give up past this; the answer is not worth more

/* The index of the last newline in `data` before `cut`, or -1. */
const lastNewline = (data, cut) => (cut <= 0 ? -1 : data.lastIndexOf(0x0a, cut - 1));

/* Cached tail of one transcript, read backwards in windows that grow fourfold.

   Each lookup gives its own limit; bytes already read are reused. */
class Tail {
  constructor(path) {
    this.path = path;
    this.size = fs.statSync(fspath(path)).size;
    this.start = this.size;
    this.data = Buffer.alloc(0);
  }

  /* Extend the cached tail toward `limit` bytes. False when it already covers that much or the file cannot be read. */
  _reach(limit) {
    const held = this.size - this.start;
    const want = Math.min(this.size, limit, Math.max(TAIL_START, held * 4));
    if (want <= held) return false;
    const start = this.size - want;
    let more;
    try {
      const fd = fs.openSync(this.path, 'r');
      try {
        const buf = Buffer.alloc(this.start - start);
        let got = 0;
        while (got < buf.length) {
          const n = fs.readSync(fd, buf, got, buf.length - got, start + got);
          if (n === 0) break;
          got += n;
        }
        more = buf.subarray(0, got);
      } finally {
        fs.closeSync(fd);
      }
    } catch (_) {
      return false;
    }
    this.data = Buffer.concat([more, this.data]);
    this.start = start;
    return true;
  }

  /* The bytes from `offset` to the end the file had when this tail was opened, reusing and extending the cached tail;
     empty when `offset` is at or past that end, or the file cannot be read that far back. */
  bytes_after(offset) {
    const at = Math.max(0, pyInt(offset));
    if (at >= this.size) return Buffer.alloc(0);
    while (at < this.start && this._reach(this.size - at)) { /* read further back */ }
    return at >= this.start ? Buffer.from(this.data.subarray(at - this.start)) : Buffer.alloc(0);
  }

  /* Yield the lines in the last `limit` bytes, newest first, leaving out a line that starts before that point. */
  * lines(...given) {
    const [limit = TAIL_MAX] = bind('lines', ['limit'], 0, given);
    const floor = Math.max(0, this.size - limit);
    let end = this.size;
    for (;;) {
      const base = this.start;
      const data = this.data;
      let cut = end - base;
      let nl = lastNewline(data, cut);
      while (nl >= 0 && base + nl + 1 >= floor) {
        yield data.toString('utf8', nl + 1, cut);
        end = base + nl;
        cut = nl;
        nl = lastNewline(data, cut);
      }
      if (nl >= 0) return;
      if (base === 0) {
        if (floor === 0) yield data.toString('utf8', 0, cut);
        return;
      }
      if (base <= floor || !this._reach(limit)) return;
    }
  }
}

/* Tail of the transcript at `path`, or null if there is no file. */
function open_tail(path) {
  if (typeof path !== 'string' || !path || !isfile(path)) return null;
  try {
    return new Tail(path);
  } catch (e) {
    if (isOSError(e)) return null;
    throw e;
  }
}

/* Whether the newest reply with any text in it matches `pattern`. False for an empty or unusable pattern.

   `reply` is that reply's text when the event hands it over (Stop does, as last_assistant_message), and then nothing
   is read. Otherwise it is looked for in the transcript, where turns made of tool calls alone are passed over, so a
   relayed reply followed by a few commands still counts as the latest one. */
const latest_reply_matches = kw(['tail', 'pattern', 'reply'], 2, function latest_reply_matches(tail, pattern, reply = null) {
  if (!truthy(pattern)) return false;
  let rx;
  try {
    rx = py_compile(pattern);
  } catch (e) {
    if (e.name === 'error') return false;
    throw e;
  }
  if (typeof reply === 'string' && strip(reply)) return Boolean(search(rx, reply));
  if (tail === null || tail === undefined) return false;
  for (const line of tail.lines(TAIL_MAX)) {
    const text = A.reply_text(line);
    if (truthy(text) && strip(text)) return Boolean(search(rx, text));
  }
  return false;
});

/* How much context the conversation is using, read back from the end of its transcript (plan_agent.usage_of reads one
   line). */

/* Tokens sent on the conversation's most recent model call, or null when none is recorded within TAIL_MAX. */
function current_context(tail) {
  if (tail === null || tail === undefined) return null;
  for (const line of tail.lines(TAIL_MAX)) {
    const tokens = A.usage_of(line);
    if (tokens !== null && tokens !== undefined) return tokens;
  }
  return null;
}

/* The model's context window as the newest line that records one gives it, or null. */
function context_window(tail) {
  if (tail === null || tail === undefined) return null;
  for (const line of tail.lines(TAIL_MAX)) {
    const window = A.window_of(line);
    if (truthy(window)) return window;
  }
  return null;
}

/*
 * Plan file names, and the files the hooks keep beside a plan.
 *
 * A plan is <session id>.json. The extension's sweep (src/workplan.js) finds plans and the side files below by these
 * names, and a file it does not recognise would never be cleaned up. Each agent gives its ids a shape of its own, so the
 * pattern is plan_agent.SESSION_ID; it has to stay narrow enough that no other file the hooks keep in the data
 * directory (client-time-zone.json and the like) passes for a plan.
 */
const SESSION_ID = A.SESSION_ID;
const SESSION_NAME = new RegExp(`^${SESSION_ID}$`);
const PLAN_NAME = new RegExp(`^${SESSION_ID}\\.json$`);

const TURN_SUFFIX = '.turn'; // the turn now running (see below)
const NUDGED_SUFFIX = '.nudged'; // what the end-of-turn reminder last spoke about (nudge-work-plan.js)
const SETTLED_SUFFIX = '.settled'; // which `doing` rows the end of a turn last asked to move on (nudge-work-plan.js)
const OFFERED_SUFFIX = '.offered'; // that a conversation with no plan was offered one (nudge-work-plan.js)
const WATERMARK_SUFFIX = '.watermark'; // which context marks have asked (refresh-work-plan.js)
const TOLD_SUFFIX = '.tz'; // what the user's time zone was last told as (tell-time-zone.js)
const IMAGES_TOLD_SUFFIX = '.images-told'; // whether the model was last told the panel shows images (tell-reply-images.js)
const COMPACTED_SUFFIX = '.compacted'; // when the context was last compacted (resume-work-plan.js)
const BRIEFED_SUFFIX = '.briefed'; // what the end of a turn last asked about the brief (nudge-work-plan.js)
const INJECTED_SUFFIX = '.injected'; // what the plan looked like when it was last injected (inject-work-plan.js)
const SKILLS_SUFFIX = '.skills'; // the skills the agent can use in the conversation, which the extension writes (below)
const SKILLS_SEEN_SUFFIX = '.skills-seen'; // how far the extension has read the agent's record to write SKILLS_SUFFIX
const SKILL_SEARCH_TOLD_SUFFIX = '.skill-search-told'; // whether the model was told about skill search (tell-skill-search.js)
const MODEL_SUFFIX = '.model.json'; // the model and effort the conversation uses next, which the extension writes (read_model)
const LOCK_SUFFIX = '.lock'; // appended to the plan's own name, not put in place of .json (see plan_lock)

/* This conversation's file, named by its session id - which is unique across every project on a machine.

   So there is no grouping directory, and the transcript path cannot give one (plan_agent.NO_GROUPING says why).
   `directory` is for a caller that has been handed the data directory itself. */
const plan_file = kw(['payload', 'directory'], 1, function plan_file(payload, directory = null) {
  const session = strip(pyStr(or(pget(payload, 'session_id'), '')));
  if (!match(SESSION_NAME, session)) return null;
  return join(truthy(directory) ? directory : data_dir(), `${session}.json`);
});

/* A file the hooks keep beside `plan`, swept with it when the conversation is gone. */
function side_file(plan, suffix) {
  return splitext(plan)[0] + suffix;
}

/*
 * The conversation's skill list, <session id>.skills beside its plan, written by the extension that hosts the agent:
 *
 *   {"format": 1, "agent": "claude-code" | "codex" | "opencode" | "antigravity", "writtenAt": TIME, "fits": true | false,
 *    "why": TEXT, "skills": [{"name": NAME, "path": ABSOLUTE PATH OF ITS SKILL.md, "invoke": NAME THE MODEL CALLS IT BY}]}
 *
 * `skills` names everything the model can load in that conversation, in the format skillfind reads as a catalog;
 * `invoke` is left out where it is the name. `fits` is false when the agent's own listing, the one it shows the model,
 * leaves some of these skills out or cuts their descriptions short. No file means the extension could not tell; the
 * hooks then treat the list as fitting.
 */

/* The skill list kept beside `plan`, or null when the file is missing, unreadable or not a JSON object. */
function read_skills(plan) {
  let value;
  try {
    value = readJson(side_file(plan, SKILLS_SUFFIX));
  } catch (_) {
    return null;
  }
  return isDict(value) ? value : null;
}

/*
 * The conversation's model, <session id>.model.json beside its plan, written by the extension that hosts the agent
 * (Agent Tower's docs/protocol.md, "Model files"):
 *
 *   {"format": 1, "agent": SOURCE ID, "writtenAt": TIME, "model": ID, "label": TEXT, "effort": TEXT,
 *    "choices": [{"model": ID, "label": TEXT, "efforts": [TEXT, ...]}],
 *    "change": {"by": KEY, "byTitle": TEXT, "at": TIME, "from": {"model": ID, "effort": TEXT}}}
 *
 * `model` and `effort` are what the conversation's next message uses, "" when it follows the agent's default or has no
 * effort; `choices` is what it can switch to, left out when the extension cannot tell; `change` records the latest
 * change a supervisor asked for, and goes once the user changes the model themselves.
 */
const MODEL_FORMAT = 1;
const MAX_MODEL_CHARS = 200;
const MAX_MODEL_CHOICES = 200;
const MAX_MODEL_EFFORTS = 10;

/* `got[key]` cut to MAX_MODEL_CHARS, `default` when it is missing, or null when it is not a string. */
const _text_field = kw(['got', 'key', 'default'], 2, function _text_field(got, key, dflt = '') {
  if (!has(got, key) || got[key] === null || got[key] === undefined) return dflt;
  return typeof got[key] === 'string' ? cpHead(got[key], MAX_MODEL_CHARS) : null;
});

/* `got[key]` as a time in milliseconds, 0 when it is missing, or null when it is not a number. */
function _time_field(got, key) {
  const v = pget(got, key);
  if (v === null) return 0;
  return isNumber(v) ? _ms(v) : null;
}

/* The model record beside `plan`, with the fields above, or null unless the file is a well-formed format 1 record.
   `label` defaults to the model id. */
function read_model(plan) {
  const got = truthy(plan) ? _read_object(side_file(plan, MODEL_SUFFIX)) : null;
  const fmt = truthy(got) ? get(got, 'format') : null;
  if (!isNumber(fmt) || num(fmt) !== MODEL_FORMAT) return null;
  const out = { format: MODEL_FORMAT };
  for (const key of ['agent', 'model', 'label', 'effort']) out[key] = _text_field(got, key);
  out.writtenAt = _time_field(got, 'writtenAt');
  if (Object.values(out).includes(null)) return null;
  out.label = truthy(out.label) ? out.label : out.model;
  const raw = get(got, 'choices');
  if (raw !== null && !Array.isArray(raw)) return null;
  const choices = [];
  for (const c of (raw || []).slice(0, MAX_MODEL_CHOICES)) {
    if (!isDict(c) || typeof get(c, 'model') !== 'string' || !c.model) continue;
    const label = typeof get(c, 'label') === 'string' && c.label ? c.label : c.model;
    const efforts = listed(get(c, 'efforts')).filter((e) => typeof e === 'string' && e).map((e) => cpHead(e, MAX_MODEL_CHARS))
      .slice(0, MAX_MODEL_EFFORTS);
    choices.push({ model: cpHead(c.model, MAX_MODEL_CHARS), label: cpHead(label, MAX_MODEL_CHARS), efforts });
  }
  out.choices = choices.length ? choices : null;
  const change = get(got, 'change');
  if (change !== null && !isDict(change)) return null;
  out.change = null;
  if (truthy(change)) {
    const was = get(change, 'from') !== null ? change.from : {};
    if (!isDict(was)) return null;
    const rec = { by: _text_field(change, 'by'), byTitle: _text_field(change, 'byTitle'), at: _time_field(change, 'at'),
      from: { model: _text_field(was, 'model'), effort: _text_field(was, 'effort') } };
    if ([rec.by, rec.byTitle, rec.at, rec.from.model, rec.from.effort].includes(null)) return null;
    out.change = rec;
  }
  return out;
}

const model_name = kw(['label', 'model'], 1, function model_name(label, model = '') {
  return collapse(pyStr(or(or(label, model), ''))) || "the agent's default model";
});

/* One entry of a model record's `choices` as the scripts list it: `label (model; effort/effort)`. */
function model_choice(c) {
  const parts = [c.model].concat(truthy(c.efforts) ? [c.efforts.join('/')] : []);
  return `${model_name(c.label, c.model)} (${parts.join('; ')})`;
}

/*
 * Closed rows moved out of a plan, kept where agents and hooks do not read them.
 *
 * A subtree whose rows are all closed, the newest of them more than ARCHIVE_AFTER seconds ago, is moved by plan-row.js
 * to closed/<session id>.json in the plan's directory - a folder rather than another *.json beside the plan, since
 * every such file there is taken to be a plan. The archive has the plan's shape, {"format": 1, "nodes": [...]}, each row
 * in it with a `row` field giving its number in the plan. The plan keeps a placeholder in its place, so that no number
 * changes:
 *
 *   {"title": TITLE CUT TO ARCHIVED_TITLE_CHARS, "state": "done" or "dropped", "archived": true}
 *
 * Agents and hooks read the plan only. The Agent Tower views read both and show the rows as they were. A placeholder
 * read without its archive is a closed row with a short title.
 */
const CLOSED_DIR = 'closed';
const ARCHIVE_AFTER = 24 * 3600;
const ARCHIVED_TITLE_CHARS = 80;

/* Where the closed rows moved out of `plan` are kept. */
function closed_file(plan) {
  return join(dirname(plan), CLOSED_DIR, basename(plan));
}

/* Whether a row is the placeholder of one moved to the archive. */
function archived(node) {
  return isDict(node) && get(node, 'archived') === true;
}

/*
 * The plan format: `format` at the top of a plan and of its archive, 1 when absent.
 *
 * PLAN_FORMAT is the format these scripts write, the same number src/workplan.js reads as its PLAN_FORMAT. A plan
 * plan-row.js starts is written with it. A plan or an archive of a later format was written by a newer Agent Tower, and
 * a copy of these scripts that changed it would write it back without what that format adds; plan-row.js leaves such a
 * file as it is and fails (newer_format).
 */
const PLAN_FORMAT = 1;

/* The format of `doc`, a parsed plan or archive, when it is later than PLAN_FORMAT; else null. */
function newer_format(doc) {
  const fmt = isDict(doc) ? get(doc, 'format') : null;
  return Number.isInteger(fmt) && fmt > PLAN_FORMAT ? fmt : null;
}

// The errors of a write refused whatever the file's own permissions, as a sandbox refuses it.
const REFUSED_ERRNOS = [os.constants.errno.EACCES, os.constants.errno.EPERM, os.constants.errno.EROFS];

/* What a message about a write that failed with `error` ends with: a space and plan_agent.WRITE_REFUSED when the write
   was refused and this agent says why that happens, else "". */
function refused_write(error) {
  const note = A.WRITE_REFUSED !== undefined ? A.WRITE_REFUSED : '';
  if (!truthy(note) || !isOSError(error)) return '';
  return REFUSED_ERRNOS.includes(oserror(error).errno) ? ` ${note}` : '';
}

/* Atomic write: write a temporary file and rename it into place. Raises on failure.

   The temporary name carries the process id and a random number, so two processes writing the same file never collide,
   also on two machines that share the folder and can give the same process id. The extension's sweeps know a day-old
   file of this form as one left behind. */
function write_atomic(path, text) {
  const tmp = `${pyStr(path)}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, encodeText(text));
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, path);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never made, or gone */ }
    throw e;
  }
}

/* write_atomic for a hook, which must never fail on a write. True when the file is there. */
function write_quietly(path, text) {
  try {
    write_atomic(path, text);
    return true;
  } catch (_) {
    return false;
  }
}

/* Read the hook's event from standard input as UTF-8: `io`.stdin() when a script's io is given (pycompat run_cli), else
   this process's standard input. */
function read_payload(io = null) {
  if (io && typeof io.stdin === 'function') return jsonLoads(io.stdin());
  let buf;
  try { buf = fs.readFileSync(0); } catch (_) { buf = Buffer.alloc(0); }
  return jsonLoads(decodeUtf8(buf));
}

/* Standard output and standard error are written in UTF-8 already (pycompat run_cli), so there is nothing to change. */
function utf8_output() {}

/*
 * How a plan's rows are walked.
 *
 * The file is hand-edited, so anything can appear where a list of rows is expected; a walk that trusted it would raise
 * on every prompt until the file was fixed.
 */

/* `value` if it is a list, else []. */
function listed(value) {
  return Array.isArray(value) ? value : [];
}

/* A row's `children`, or an empty list when it has none or they are not a list. */
function children(node) {
  return isDict(node) ? listed(get(node, 'children')) : [];
}

/* Whether any row among `nodes`, at any depth, is in `state`. */
function any_in(nodes, state) {
  return listed(nodes).some((n) => isDict(n) && (get(n, 'state') === state || any_in(children(n), state)));
}

// The command that changes a row, beside this file, given with its full path so it never has to be found.
const ROW_TOOL = join(__dirname, 'plan-row.js');

/* How the scripts are started here, as a list of words: Agent Tower's Node launcher, at the path that does not change
   (src/node-launcher.js launcherPath()), which runs the Node recorded for this machine. */
function launcher() {
  return [nodePath.join(os.homedir(), '.agent-tower', 'bin', WINDOWS ? 'run-node.cmd' : 'run-node')];
}

/* Whether the launcher's path has to be quoted, which PowerShell runs only with `&` in front. */
function launcher_quoted() {
  const first = launcher()[0];
  return shlex_quote(first) !== first;
}

/* The command line that changes a row of `plan`, every word quoted for the shell.

   The launcher is given by its full path, which a POSIX shell runs as it is. On Windows a quoted path needs `&` in front
   in PowerShell, which the agent may use: an agent whose shell there is not known writes the line with plan_agent's
   windows_line(), and the others' help says to put `&` in front when launcher_quoted() is true. An agent whose
   plan_agent has windows_row() gives its own line on Windows, where that answers one. */
function row_command(plan) {
  if (WINDOWS && typeof A.windows_row === 'function') {
    const line = A.windows_row(plan);
    if (line) return line;
  }
  return [...launcher(), ROW_TOOL, plan].map(shlex_quote).join(' ');
}

/*
 * The lock around a read, change and write of a plan.
 *
 * Every writer of a plan (the row command, the extension when a row is changed from the tree, and Codex's MCP server)
 * reads the whole file, changes one row and writes it all back, so two at once would silently lose the first write.
 * Each holds <plan file>.lock for that whole span, by the same rules. The lock is a directory because mkdir is atomic
 * on every file system.
 *
 * A lock older than LOCK_STALE was left by a process that died holding it and is removed. LOCK_WAIT is longer than
 * LOCK_STALE; a lock still held after it belongs to a live writer, and the caller refuses to write.
 */
const LOCK_STALE = 10;
const LOCK_WAIT = LOCK_STALE + 1.0;
const LOCK_POLL = 0.025;

const monotonic = () => Number(process.hrtime.bigint()) / 1e9;

/* The lock on one plan, held from __enter__() (which says whether it was taken) to __exit__(), as a `with` statement
   holds it: lock = plan_lock(plan); held = lock.__enter__(); try { ... } finally { lock.__exit__(); }. */
class PlanLock {
  constructor(plan, on_miss, on_error) {
    this.plan = plan;
    this.on_miss = on_miss;
    this.on_error = on_error;
    this.lock = null;
    this.held = false;
  }

  __enter__() {
    if (typeof this.plan !== 'string') throw new TypeError(`unsupported operand type(s) for +: '${typeName(this.plan)}' and 'str'`);
    const lock = this.plan + LOCK_SUFFIX;
    const missed = (why) => { if (truthy(this.on_miss)) this.on_miss(why); };
    const failed = (e) => { if (truthy(this.on_error)) this.on_error(e); };
    const deadline = monotonic() + LOCK_WAIT;
    let held = false;
    let denied = null;
    for (;;) {
      try {
        fs.mkdirSync(lock);
        held = true;
        break;
      } catch (raw) {
        if (!isOSError(raw)) throw raw;
        const e = oserror(raw);
        if (e.name === 'FileExistsError') denied = null;
        // No directory, so no plan in it for anyone else to be changing.
        else if (e.name === 'FileNotFoundError') break;
        else if (e.name === 'PermissionError' && WINDOWS) {
          // Windows refuses to make it again while the removed one is still open somewhere, as access denied.
          denied = raw;
        } else {
          failed(raw);
          missed(`could not make ${lock} (${e.strerror || e.message})`);
          break;
        }
      }
      if (monotonic() >= deadline) {
        if (truthy(this.on_miss)) {
          if (denied !== null) {
            failed(denied);
            const words = oserror(denied);
            this.on_miss(`could not make ${lock} for ${pyG(LOCK_WAIT)} seconds (${words.strerror || words.message})`);
          } else this.on_miss(`${lock} was still held after ${pyG(LOCK_WAIT)} seconds`);
        }
        break;
      }
      if (denied !== null) {
        sleep(LOCK_POLL);
        continue;
      }
      let stale;
      try {
        stale = Date.now() / 1000 - fs.statSync(lock).mtimeMs / 1000 > LOCK_STALE;
      } catch (raw) {
        if (isOSError(raw)) continue;
        throw raw;
      }
      if (stale) {
        try {
          fs.rmdirSync(lock);
          continue;
        } catch (raw) {
          if (!isOSError(raw)) throw raw;
        }
      }
      sleep(LOCK_POLL);
    }
    this.lock = lock;
    this.held = held;
    return held;
  }

  __exit__() {
    if (this.held) {
      this.held = false;
      try { fs.rmdirSync(this.lock); } catch (_) { /* gone already */ }
    }
    return false;
  }
}

/* The lock on `plan`, to hold around a read, change and write of it (PlanLock). `on_miss` is called with a reason when
   it was not taken, and `on_error` before it with the error that kept the lock from being made, when one did. */
const plan_lock = kw(['plan', 'on_miss', 'on_error'], 1, function plan_lock(plan, on_miss = null, on_error = null) {
  return new PlanLock(plan, on_miss, on_error);
});

/* The time now, written the way every time in a plan is written. */
function now_stamp() {
  return isoformat(Date.now(), { timespec: 'seconds' });
}

const STAMP = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/* A time from a plan as seconds, or null for absent and for anything unparseable.

   Times are written by hand as often as by a script, so more than one spelling turns up: `date -Is` on some systems
   leaves the colon out of the offset. A time with no offset at all is taken as UTC, which is what every script here
   writes. A date or time out of range, or an offset of a day or more, is unparseable, as datetime.fromisoformat()
   refuses it. */
function epoch(stamp) {
  const m = typeof stamp === 'string' ? match(STAMP, strip(stamp)) : null;
  if (!m) return null;
  let zone = m[3] || '+00:00';
  if (zone === 'Z') zone = '+00:00';
  else if (!zone.includes(':')) zone = `${zone.slice(0, 3)}:${zone.slice(3)}`;
  const [y, mo, d] = m[1].split('-').map(Number);
  const [h, mi, s] = m[2].split(':').map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > (mo === 2 && leap ? 29 : DAYS[mo - 1]) || h > 23 || mi > 59 || s > 59) return null;
  const offset = (zone[0] === '-' ? -1 : 1) * (Number(zone.slice(1, 3)) * 3600 + Number(zone.slice(4, 6)) * 60);
  if (Math.abs(offset) >= 86400) return null;
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d);
  t.setUTCHours(h, mi, s, 0);
  return t.getTime() / 1000 - offset;
}

/*
 * The mark the injection hook leaves beside the plan when a turn begins, for the hook that watches the turn.
 *
 * That second hook runs after tool calls and needs facts it cannot see from where it stands: when this turn began, so
 * that it can tell whether the plan has been written since; how much the turn has changed so far; and whether it has
 * already spoken. All three belong to the turn rather than to the plan, so they are kept beside the plan rather than in
 * it - the plan is the user's and the model's file, and no hook writes to it.
 *
 * A turn is named by the id the agent puts on every turn-scoped hook's input (plan_agent.TURN_FIELD): one id from a
 * prompt until the turn ends, the same on every event in between. A mark carrying any other id is from an earlier
 * turn, and reads as no mark at all.
 */

function turn_file(plan) {
  return side_file(plan, TURN_SUFFIX);
}

function read_turn(plan) {
  let turn;
  try {
    turn = readJson(turn_file(plan));
  } catch (_) {
    return null;
  }
  return isDict(turn) ? turn : null;
}

/* Write the turn mark; true on success. */
function write_turn(plan, turn) {
  return write_quietly(turn_file(plan), json_dumps(turn));
}

const UNREAD_MARK = Object.freeze(Object.create(null));

/* The mark beside `plan` if it is for this event's turn, else null. `mark` is read_turn(plan) when the caller has
   already read it. */
const this_turn = kw(['plan', 'payload', 'mark'], 2, function this_turn(plan, payload, mark = UNREAD_MARK) {
  const prompt = pget(payload, A.TURN_FIELD);
  if (typeof prompt !== 'string' || !prompt) return null;
  const turn = mark === UNREAD_MARK ? read_turn(plan) : mark;
  return truthy(turn) && pget(turn, 'prompt') === prompt ? turn : null;
});

/* Start time (epoch seconds) of this event's turn, from the mark beside `plan`; null if the mark is missing or is for
   another turn. */
const turn_began = kw(['plan', 'payload', 'mark'], 2, function turn_began(plan, payload, mark = UNREAD_MARK) {
  const turn = this_turn(plan, payload, mark);
  const began = truthy(turn) ? get(turn, 'began') : null;
  return isNumber(began) ? num(began) : null;
});

// How a notice or a hand-off to a supervisor conversation starts. A notice goes on with the name of the extension that
// sent it; older builds began it "Steward notice" (a transcript can hold both). The chat pages read notices the same
// way (chat/src/notices.js). Claude Code puts one of its lines for a message from another session before it, with or
// without a cross-session-message tag.
const STEWARD_NOTICES = ['Supervisor notice from ', 'Steward notice from ', 'Handoff from '];
const PEER_LEAD = '(?:Another Claude session sent a message(?: while you were working)?'
  + '|A peer session sent a message while you were working):';
const PEER_TAG = '<cross-session-message\\b[^>]*>';
const PEER_WRAPPER = py_compile(`\\s*(?:${PEER_LEAD}\\s*)?(?:${PEER_TAG}\\s*)?`);
const PEER_START = py_compile(`\\s*(?:${PEER_LEAD}|${PEER_TAG})`);

// The last line of every notice and hand-off Agent Tower sends (chat/src/notices.js NOTICE_END). Claude Code joins the
// messages that waited for a turn to end into one, so what follows that line is a message of its own.
const NOTICE_END = '[End of this Agent Tower notice. Any text after this line came as a separate message: the user typed it, '
  + 'unless it begins as another notice, a handoff or a message from another conversation.]';

/* `text` after its last NOTICE_END, stripped: the message Claude Code joined to the notices before it. `text` itself
   when it has no NOTICE_END. */
function past_notices(text) {
  if (typeof text === 'string' && text.includes(NOTICE_END)) return strip(text.slice(text.lastIndexOf(NOTICE_END) + NOTICE_END.length));
  return text;
}

/* Whether the text a turn began with starts with one of STEWARD_NOTICES, wrapped or not; quoting one does not count,
   nor does a notice with a message joined after it (past_notices). */
function steward_notice(prompt) {
  if (typeof prompt !== 'string') return false;
  const at = match(PEER_WRAPPER, prompt)[0].length;
  return STEWARD_NOTICES.some((s) => prompt.startsWith(s, at)) && !(prompt.includes(NOTICE_END) && truthy(past_notices(prompt)));
}

/* Whether the text a turn began with is a message another session sent, as Claude Code delivers one. */
function peer_message(prompt) {
  return typeof prompt === 'string' && match(PEER_START, prompt) !== null;
}

/* Whether this event's turn was begun by a steward notice, as the injection marked it. */
const notice_turn = kw(['plan', 'payload', 'mark'], 2, function notice_turn(plan, payload, mark = UNREAD_MARK) {
  const turn = this_turn(plan, payload, mark);
  return truthy(turn) && get(turn, 'notice') === true;
});

/* Whether this event's turn was begun by a message from another session, as the injection marked it. */
const peer_turn = kw(['plan', 'payload', 'mark'], 2, function peer_turn(plan, payload, mark = UNREAD_MARK) {
  const turn = this_turn(plan, payload, mark);
  return truthy(turn) && get(turn, 'peer') === true;
});

/*
 * Who set a conversation's title, and the renames and title suggestions a conversation made. docs/protocol.md,
 * "Title records", is the format; times in both files are epoch milliseconds, as the extensions write them.
 *
 * <session id>.title.json beside the plan is written only by the extension that shows the conversation:
 *
 *   {"format": 1, "title": TEXT, "by": "user" | "self" | "supervisor" | "extension", "at": TIME, "steward": ID}
 *
 * <session id>.titling.json beside it is written only by the scripts here (retitle.js, steward-relay.js), whole each
 * time:
 *
 *   {"format": 1, "last": {"at": TIME, "kind": "rename" | "suggest", "key": KEY},
 *    "suggested": [{"key": KEY, "from": TEXT, "to": TEXT, "why": TEXT, "at": TIME}]}
 *
 * A supervisor's record keeps its latest rename or title suggestion in `last`, and the newest MAX_SUGGESTED suggestions
 * it made. A conversation no supervisor manages records only the suggestions it made for itself, with its own session
 * id as the key.
 */
const TITLE_SUFFIX = '.title.json';
const TITLING_SUFFIX = '.titling.json';
const TITLING_FORMAT = 1;
const TITLE_BY = ['user', 'self', 'supervisor', 'extension'];
// The widest title a conversation or a supervisor may set, as width() counts it. The extensions apply the same limit to
// the requests they get, counted by shared/host/text-width.js; a rename typed in a list is not limited.
const TITLE_WIDTH = 32;
// After the conversation or a supervisor sets a title, neither renames it again for this long.
const TITLE_EVERY = 24 * 3600;
// A supervisor that renames or suggests a title less than this long after its last one is told to ask the user first.
const TITLE_SOON = 30 * 60;
const MAX_SUGGESTED = 50;

// What goes stale in a title, kept narrow: a title is refused only for what cannot be part of the work's name. The chat
// pages keep the same list for OpenCode's set_title (chat/src/host/title-record.js).
//   a date: 2026-11-30 or 2026/11/30; a year and month, or a month and day, written with the Chinese characters for
//     year, month and day; or a month's name, capitalised, with a day (Nov 30, 3 March); not a year and month in digits
//     alone, a weekday, or "today";
//   a percentage: a number before a percent sign, ASCII or full-width, or the Chinese word for percent;
//   a progress word: WIP anywhere, and the others in PROGRESS_WORDS only in brackets or set off at the start or end by
//     a colon, a dash or a bar, since a title such as "Show done rows" names work about progress;
//   a progress count: a fraction in brackets, (3/5), or "step 3 of 5";
//   a progress mark: any of four check mark characters.
// Left out on purpose: blocked, waiting, pending, TODO, fixed and resolved, which name the work in titles such as
// "Unblocked queue" and "Pending requests".
// The patterns are in Python's syntax and compiled by py_compile(), so that \d, \s and $ read as Python reads them.
const _MONTH = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?'
  + '|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const _DAY = '\\d{1,2}(?:st|nd|rd|th)?';
// The Chinese ones mean done, not done, finished, in progress, being handled, resolved, sorted out (two forms), ended
// and merged.
const PROGRESS_WORDS = ['done', 'finished', 'unfinished', 'completed', 'in progress', 'in-progress',
  '\u5df2\u5b8c\u6210', '\u672a\u5b8c\u6210', '\u5b8c\u6210\u4e86', '\u8fdb\u884c\u4e2d',
  '\u5904\u7406\u4e2d', '\u5df2\u89e3\u51b3', '\u5df2\u641e\u5b9a', '\u641e\u5b9a\u4e86',
  '\u5df2\u7ed3\u675f', '\u5df2\u5408\u5165'];
/* re.escape(s): a backslash before each character that can mean something in a pattern. */
const reEscape = (s) => s.replace(/[()[\]{}?*+\-|^$\\.&~# \t\n\r\v\f]/g, (c) => `\\${c}`);
const _WORD = `(?:${[...PROGRESS_WORDS].sort((a, b) => cpLength(b) - cpLength(a)).map(reEscape).join('|')})`;
const _SEP_AFTER = '(?:-\\s|[\u2013\u2014:\uff1a|\uff5c\u00b7])';
const _SEP_BEFORE = '(?:\\s-|[\u2013\u2014:\uff1a|\uff5c\u00b7])';
// Compiled by the first stale_in call rather than at load: every hook requires this module and few of them check a
// title.
let STALE = null;

function _stale_rules() {
  if (STALE === null) {
    STALE = [
      ['a date', py_compile('(?<!\\d)(?:19|20)\\d\\d[-/]\\d{1,2}[-/]\\d{1,2}(?!\\d)')],
      ['a date', py_compile('(?<!\\d)\\d{4}\\s*\u5e74\\s*\\d{1,2}\\s*\u6708|(?<!\\d)\\d{1,2}\\s*\u6708\\s*\\d{1,2}\\s*[\u65e5\u53f7]')],
      ['a date', py_compile(`(?<![A-Za-z])${_MONTH}\\.? ${_DAY}(?![0-9A-Za-z])|(?<![0-9A-Za-z])${_DAY} ${_MONTH}(?![A-Za-z])`)],
      ['a percentage', py_compile('\\d+(?:\\.\\d+)?\\s*[%\uff05]|\u767e\u5206\u4e4b')],
      ['a progress word', py_compile('(?<![a-z])wip(?![a-z])', 'i')],
      ['a progress word', py_compile(`[\\[(\uff08\u3010]\\s*${_WORD}\\s*[\\])\uff09\u3011]`, 'i')],
      ['a progress word', py_compile(`^\\s*${_WORD}\\s*${_SEP_AFTER}|${_SEP_BEFORE}\\s*${_WORD}\\s*[.!\u3002\uff01]?\\s*$`, 'i')],
      ['a progress count', py_compile('[\\[(\uff08\u3010]\\s*\\d+\\s*/\\s*\\d+\\s*[\\])\uff09\u3011]|(?<![a-z])step \\d+ of \\d+(?![0-9a-z])', 'i')],
      ['a progress mark', py_compile('[\u2705\u2714\u2611\u2713]')],
    ];
  }
  return STALE;
}

/* [what it is, the text] for the first part of `title` that goes stale, or null. */
function stale_in(title) {
  const text = collapse(pyStr(or(title, '')));
  for (const [kind, rx] of _stale_rules()) {
    const m = search(rx, text);
    if (m) return [kind, strip(m[0])];
  }
  return null;
}

/* `value` when it is a time in milliseconds above 0, else 0. */
function _ms(value) {
  const n = num(value);
  const ok = typeof n === 'number' && Number.isFinite(n);
  return ok && n > 0 ? value : 0;
}

function _read_object(path) {
  let got;
  try {
    got = readJson(path);
  } catch (e) {
    if (isOSError(e) || ['JSONDecodeError', 'UnicodeDecodeError'].includes(e.name)) return null;
    throw e;
  }
  return isDict(got) ? got : null;
}

/* A time in milliseconds as the scripts print it: 2026-01-15 09:30 UTC. */
function utc_minute(ms) {
  const n = Number(num(ms));
  if (!Number.isFinite(n)) throw pyError(Number.isNaN(n) ? 'ValueError' : 'OverflowError', Number.isNaN(n) ? 'Invalid value NaN (not a number)' : 'cannot convert float infinity to integer');
  const d = new Date(Math.floor(n / 1000) * 1000);
  if (Number.isNaN(d.getTime())) throw pyError('OverflowError', 'timestamp out of range for platform time_t');
  const two = (v) => String(v).padStart(2, '0');
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/* The title record beside `plan` as {title, by, at, steward}, or null when the file is missing or does not parse. A
   `by` that is none of TITLE_BY reads as "user", the value the extensions give a change they cannot place. `steward`
   is the supervisor's key: a Claude Code session id, read in lower case, or another agent's "<source id>:<session
   id>", whose session id keeps its case. */
function read_title(plan) {
  const got = truthy(plan) ? _read_object(side_file(plan, TITLE_SUFFIX)) : null;
  const fmt = truthy(got) ? get(got, 'format') : null;
  if (!Number.isInteger(fmt) || fmt < 1) return null;
  const text = (k) => (typeof get(got, k) === 'string' ? got[k] : '');
  const steward = text('steward');
  return { title: text('title'), by: TITLE_BY.includes(get(got, 'by')) ? got.by : 'user', at: _ms(get(got, 'at')),
    steward: steward.includes(':') ? steward : steward.toLowerCase() };
}

/* The folder Agent Tower's windows share (`~/.agent-work-plan`, or AGENT_WORK_PLAN_HOME). */
function attention_home() {
  return process.env.AGENT_WORK_PLAN_HOME || join(home(), '.agent-work-plan');
}

/* The title of conversation `key` as this machine last saw it, or "". Looks first in the attention files of Agent
   Tower's live windows (rewritten in the last minute), which list the conversations they show; then in the
   conversation's title record, which sits beside `plan` when the conversation is this agent's and in the Claude Code
   work plan plugin's data folder when it is Claude Code's. Another agent's plan folder is not known here. */
const conversation_title = kw(['key', 'plan', 'home', 'now_ms'], 2, function conversation_title(key, plan, homeDir = null, now_ms = null) {
  const [source, session] = key_parts(key);
  const now = now_ms === null ? Date.now() : num(now_ms);
  const folder = join(truthy(homeDir) ? homeDir : attention_home(), 'attention');
  let names;
  try {
    names = fs.readdirSync(folder).sort(cpCompare);
  } catch (e) {
    if (!isOSError(e)) throw e;
    names = [];
  }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const got = _read_object(join(folder, name));
    const at = truthy(got) ? get(got, 'at') : null;
    if (!truthy(_ms(at)) || !(now - num(at) < 60000) || !Array.isArray(get(got, 'items'))) continue;
    for (const it of got.items.slice(0, 500)) {
      if (isDict(it) && canonical_source(get(it, 'sourceId')) === canonical_source(source) && get(it, 'sessionId') === session) {
        const title = collapse(pyStr(or(get(it, 'title'), '')));
        if (title && title !== session) return cpHead(title, MAX_AWAITS_TITLE);
      }
    }
  }
  const places = [];
  if (canonical_source(source) === canonical_source(A.SOURCE_ID) && truthy(plan)) places.push(join(dirname(plan), `${session}.json`));
  if (source === CLAUDE_SOURCE) places.push(join(claude_data.folder(), `${session}.json`));
  for (const place of places) {
    const record = read_title(place);
    const title = record ? collapse(record.title) : '';
    if (title) return cpHead(title, MAX_AWAITS_TITLE);
  }
  return '';
});

/* Like read_title, for the titling record beside `plan`, with an empty record in place of none. */
function read_titling(plan) {
  const got = _read_object(side_file(plan, TITLING_SUFFIX)) || {};
  const last = isDict(get(got, 'last')) ? got.last : {};
  const out = { format: TITLING_FORMAT, last: null, suggested: [] };
  if (truthy(_ms(get(last, 'at')))) {
    out.last = { at: _ms(last.at), kind: pyStr(or(get(last, 'kind'), '')), key: pyStr(or(get(last, 'key'), '')) };
  }
  for (const s of listed(get(got, 'suggested'))) {
    if (isDict(s) && typeof get(s, 'key') === 'string' && typeof get(s, 'to') === 'string') {
      out.suggested.push({ key: s.key, from: pyStr(or(get(s, 'from'), '')), to: s.to, why: pyStr(or(get(s, 'why'), '')),
        at: _ms(get(s, 'at')) });
    }
  }
  return out;
}

/* Reads the titling record, lets `change` alter it, and writes it back whole when `change` returns true. Returns what
   `change` returned. Raises OSError when it cannot be written. */
function _change_titling(plan, change) {
  const path = side_file(plan, TITLING_SUFFIX);
  makedirs(dirname(path) || '.', true);
  const lock = plan_lock(path);
  lock.__enter__();
  try {
    const record = read_titling(plan);
    const done = change(record);
    if (truthy(done)) {
      record.suggested = record.suggested.slice(-MAX_SUGGESTED);
      write_atomic(path, json_dumps(record, { ensure_ascii: false }));
    }
    return done;
  } finally {
    lock.__exit__();
  }
}

/* Adds a title suggestion for conversation `key` and returns null; when the same `to` is already suggested for `key`,
   writes nothing and returns that earlier suggestion. With `latest` the new one also becomes the record's `last`. */
const note_suggestion = kw(['plan', 'key', 'was', 'to', 'why', 'now_ms', 'latest'], 5,
  function note_suggestion(plan, key, was, to, why, now_ms = null, latest = true) {
    const at = pyInt(now_ms !== null ? now_ms : Date.now());
    const wanted = collapse(pyStr(to));
    const earlier = [];
    const change = (record) => {
      earlier.push(...record.suggested.filter((s) => s.key === key && collapse(s.to) === wanted));
      if (earlier.length) return false;
      record.suggested.push({ key, from: pyStr(or(was, '')), to: wanted, why: strip(pyStr(or(why, ''))), at });
      if (truthy(latest)) record.last = { at, kind: 'suggest', key };
      return true;
    };
    _change_titling(plan, change);
    return earlier.length ? earlier[0] : null;
  });

/* Sets the titling record's `last` to a rename of conversation `key`, at `now_ms` or now. */
const note_renamed = kw(['plan', 'key', 'now_ms'], 2, function note_renamed(plan, key, now_ms = null) {
  const at = pyInt(now_ms !== null ? now_ms : Date.now());
  return _change_titling(plan, (record) => {
    record.last = { at, kind: 'rename', key };
    return true;
  });
});

/* Minutes since the titling record's `last` when that is less than TITLE_SOON ago, else null. */
const recent_titling = kw(['plan', 'now_ms'], 1, function recent_titling(plan, now_ms = null) {
  const { last } = read_titling(plan);
  const now = now_ms !== null ? num(now_ms) : Date.now();
  if (!last || !(now - num(last.at) >= 0 && now - num(last.at) < TITLE_SOON * 1000)) return null;
  return Math.floor((now - num(last.at)) / 60000);
});

/* What is wrong with the words of a new title, as a sentence, or "". The width counts for every rename; a date, a
   percentage or a word about progress only for one the user did not ask for, since then the words are the user's. */
const title_fault = kw(['title', 'asked'], 1, function title_fault(title, asked = false) {
  const text = collapse(pyStr(or(title, '')));
  if (!text) return 'the title is empty';
  const wide = width(text);
  if (wide > TITLE_WIDTH) {
    return `the title is ${wide} wide, over the limit of ${TITLE_WIDTH}; shorten it. A CJK or full-width character or an emoji counts `
      + '2, any other character 1';
  }
  const stale = truthy(asked) ? null : stale_in(text);
  if (stale) return `the title has "${stale[1]}", ${stale[0]}, which goes stale; name the work instead`;
  return '';
});

/* ["user" or "daily", the reason as a sentence] when `record`, a title record, rules out a rename the user did not ask
   for; null otherwise. */
const title_rule = kw(['record', 'now_ms'], 1, function title_rule(record, now_ms = null) {
  if (!truthy(record)) return null;
  if (record.by === 'user') {
    return ['user', 'the user named this conversation, so it keeps that title until they ask for another; suggest '
      + 'the new title in your reply instead'];
  }
  const now = now_ms !== null ? num(now_ms) : Date.now();
  const { at } = record;
  if (['self', 'supervisor'].includes(record.by) && truthy(at) && now - num(at) < TITLE_EVERY * 1000) {
    const who = record.by === 'self' ? 'it renamed itself' : 'a supervisor renamed it';
    return ['daily', `${who} at ${utc_minute(at)}; unless the user asks for a new title, it can be renamed again after `
      + `${utc_minute(num(at) + TITLE_EVERY * 1000)}`];
  }
  return null;
});

/* The plan file of conversation `session_id` in `directory`, beside which its title records are kept. */
const title_plan = kw(['session_id', 'directory'], 1, function title_plan(session_id, directory = null) {
  return join(truthy(directory) ? directory : data_dir(), `${pyStr(session_id)}.json`);
});

/* Why `title` may not be set on conversation `session_id`, as a sentence to give the model; null when it may. A rename
   the user asked for (`asked`) is held only to TITLE_WIDTH. Any other is also refused while the user's title stands or
   within a day of the last rename by the conversation or a supervisor (title_rule), and for a date, a percentage or a
   word about progress (STALE). The conversation's plan is in `directory`. */
const check_title = kw(['session_id', 'title', 'directory', 'asked', 'now_ms'], 2,
  function check_title(session_id, title, directory = null, asked = false, now_ms = null) {
    const rule = truthy(asked) ? null : title_rule(read_title(title_plan(session_id, directory)), now_ms);
    if (rule) return rule[1];
    return title_fault(title, asked) || null;
  });

/*
 * Renaming a conversation at its own request: request_retitle here, and retitle.js, which calls it.
 *
 * The agents give the model no way to rename its own conversation, and a model writing the title into the agent's own
 * records is the kind of change the hosts do not take on trust. So the request goes to the VS Code extension hosting
 * the conversation, which renames it with the agent's own method. docs/protocol.md, "Retitle requests", is the format:
 * the request in <data directory>/retitle/<key>.json, the answer in <key>.result.json beside it.
 */
const RETITLE_DIR = 'retitle';
const RETITLE_KEY = /^[0-9a-z]{12,40}$/;
// How long a request waits for a window to answer, and how much longer once a window has taken it: the hosts check the
// conversation's own record of the call, which the agent writes a moment after the call starts.
const RETITLE_WAIT = 15.0;
const RETITLE_CLAIMED_WAIT = 10.0;
const RETITLE_POLL = 0.2;

function _retitle_answer(path) {
  let got;
  try {
    got = readJson(path);
  } catch (e) {
    if (isOSError(e) || ['JSONDecodeError', 'UnicodeDecodeError'].includes(e.name)) return null;
    throw e;
  }
  try { fs.unlinkSync(path); } catch (_) { /* taken away already */ }
  got = isDict(got) ? got : {};
  return { outcome: pyStr(or(get(got, 'outcome'), 'failed')), reason: pyStr(or(get(got, 'reason'), '')),
    title: pyStr(or(get(got, 'title'), '')) };
}

/* Asks the extension to rename the conversation `session_id` to `title`, and waits for its answer.

   The title goes into the request as given, once check_title has passed it; the host cleans it of runs of white space
   and of its own marks. `asked` marks a rename the user asked for: the request then carries "asked": true, and the
   window renames only if the user typed a message there shortly before.

   Returns {outcome, reason, title}. When a window answers, the outcome is the host's: "done" with the title it set,
   "refused" or "failed". A title check_title refuses comes back "refused", with no request written. The outcome is
   "untaken" when no window took the request within `wait` seconds, and the request is then withdrawn; "unclear" when a
   window took it but gave no answer within `claimed_wait` seconds more. */
const request_retitle = kw(['session_id', 'title', 'directory', 'via', 'wait', 'claimed_wait', 'asked'], 2,
  function request_retitle(session_id, title, directory = null, via = 'command', wait = RETITLE_WAIT,
    claimed_wait = RETITLE_CLAIMED_WAIT, asked = false) {
    const refused = (why) => ({ outcome: 'refused', reason: why, title: '' });
    if (typeof session_id !== 'string' || !match_end(SESSION_NAME, session_id)) {
      return refused(`${pyRepr(session_id)} is not a ${A.AGENT} conversation id`);
    }
    const text = typeof title === 'string' ? title : '';
    if (!strip(text)) return refused('the title is empty');
    const base = truthy(directory) ? directory : data_dir();
    const fault = check_title(session_id, text, base, asked);
    if (truthy(fault)) return refused(fault);
    const folder = join(base, RETITLE_DIR);
    const key = `${Date.now().toString(16)}${crypto.randomBytes(6).toString('hex')}`;
    const request = join(folder, `${key}.json`);
    const answer = join(folder, `${key}.result.json`);
    const asking = { format: 1, key, agent: A.AGENT, sessionId: session_id, title: text, at: Date.now(), via };
    if (truthy(asked)) asking.asked = true;
    try {
      makedirs(folder, true);
      write_atomic(request, json_dumps(asking, { ensure_ascii: false }));
    } catch (e) {
      if (!isOSError(e)) throw e;
      return { outcome: 'failed', reason: `the request could not be written (${oserror(e).message})`, title: '' };
    }
    let end = Date.now() / 1000 + num(wait);
    while (Date.now() / 1000 < end) {
      const got = _retitle_answer(answer);
      if (got) return got;
      sleep(RETITLE_POLL);
    }
    const withdrawn = join(folder, `${key}.withdrawn`);
    try {
      fs.renameSync(request, withdrawn);
    } catch (raw) {
      if (!isOSError(raw)) throw raw;
      end = Date.now() / 1000 + num(claimed_wait);
      while (Date.now() / 1000 < end) {
        const got = _retitle_answer(answer);
        if (got) return got;
        sleep(RETITLE_POLL);
      }
      return { outcome: 'unclear', title: '',
        reason: `a VS Code window took the request but gave no answer within ${pyInt(num(wait) + num(claimed_wait))} seconds` };
    }
    try { fs.unlinkSync(withdrawn); } catch (_) { /* gone already */ }
    return { outcome: 'untaken', title: '', reason: `no VS Code window took the request within ${pyInt(wait)} seconds` };
  });

module.exports = {
  canonical_key, canonical_source,
  STATES, OPEN_STATES, CLOSED_STATES, WAITING_ON, HELD_STATES, AWAITS_ON, MAX_AWAITS_TITLE, CLAUDE_KEY, OTHER_KEY,
  ROW_NUMBER, CLAUDE_SOURCE, conversation_key, key_parts, own_key, awaits_of, MAX_QUESTION_CHARS, QUESTION_MARK,
  questions_in, data_dir, SETTINGS_FILE, DEFAULTS, SKILL_SEARCH_VALUES, extension_gone, settings, MAX_DETAIL_LINES,
  MAX_DETAIL_CHARS, detail_over, BRIEF_WIDTH, STATUS_PARTS, width, brief_of, TAIL_START, TAIL_MAX, Tail, open_tail,
  latest_reply_matches, current_context, context_window, SESSION_ID, SESSION_NAME, PLAN_NAME, TURN_SUFFIX, NUDGED_SUFFIX,
  SETTLED_SUFFIX, OFFERED_SUFFIX, WATERMARK_SUFFIX, TOLD_SUFFIX, IMAGES_TOLD_SUFFIX, COMPACTED_SUFFIX, BRIEFED_SUFFIX,
  INJECTED_SUFFIX, SKILLS_SUFFIX, SKILLS_SEEN_SUFFIX, SKILL_SEARCH_TOLD_SUFFIX, MODEL_SUFFIX, LOCK_SUFFIX, plan_file,
  side_file, read_skills, MODEL_FORMAT, MAX_MODEL_CHARS, MAX_MODEL_CHOICES, MAX_MODEL_EFFORTS, _text_field, _time_field,
  read_model, model_name, model_choice, CLOSED_DIR, ARCHIVE_AFTER, ARCHIVED_TITLE_CHARS, closed_file, archived,
  PLAN_FORMAT, newer_format, REFUSED_ERRNOS, refused_write, write_atomic, write_quietly, read_payload, utf8_output,
  listed, children, any_in, ROW_TOOL, launcher, launcher_quoted, row_command, LOCK_STALE, LOCK_WAIT, LOCK_POLL,
  plan_lock, now_stamp, STAMP, epoch, turn_file, read_turn, write_turn, UNREAD_MARK, this_turn, turn_began,
  STEWARD_NOTICES, PEER_LEAD, PEER_TAG, PEER_WRAPPER, PEER_START, NOTICE_END, past_notices, steward_notice, peer_message,
  notice_turn, peer_turn, TITLE_SUFFIX, TITLING_SUFFIX, TITLING_FORMAT, TITLE_BY, TITLE_WIDTH, TITLE_EVERY, TITLE_SOON,
  MAX_SUGGESTED, _MONTH, _DAY, PROGRESS_WORDS, _WORD, _SEP_AFTER, _SEP_BEFORE, _stale_rules, stale_in, _ms,
  _read_object, utc_minute, read_title, attention_home, conversation_title, read_titling, _change_titling,
  note_suggestion, note_renamed, recent_titling, title_fault, title_rule, title_plan, check_title, RETITLE_DIR,
  RETITLE_KEY, RETITLE_WAIT, RETITLE_CLAIMED_WAIT, RETITLE_POLL, _retitle_answer, request_retitle,
  PlanLock, py_compile, match_end,
};
// Compiled by the first stale_in call: read when it is asked for, as plan_common.STALE gives the module's value then.
Object.defineProperty(module.exports, 'STALE', { enumerable: true, get: () => STALE });
