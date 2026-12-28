'use strict';
/*
 * The few pieces of Python's behaviour that the JavaScript port has to reproduce
 * so that both implementations print the same text and write the same files:
 * str.split() / str.strip() whitespace, float formatting and rounding, the json
 * module's reader and writer, os.path on POSIX and Windows, and the text of
 * OSError and UnicodeDecodeError messages.
 */
const fs = require('fs');
const os = require('os');
const nodePath = require('path');

const IS_WIN = process.platform === 'win32';

/* ---------- whitespace ---------- */

// str.isspace() and re's \s: the same 29 code points.
const WS = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_RUN = new RegExp('[' + WS + ']+', 'g');
const NON_WS_RUN = new RegExp('[^' + WS + ']+', 'g');
const LEAD_WS = new RegExp('^[' + WS + ']+');
const TRAIL_WS = new RegExp('[' + WS + ']+$');

function ws_split(s) {
  return String(s).match(NON_WS_RUN) || [];
}
function strip(s) {
  return String(s).replace(LEAD_WS, '').replace(TRAIL_WS, '');
}
function lstrip(s) {
  return String(s).replace(LEAD_WS, '');
}
function rstrip(s) {
  return String(s).replace(TRAIL_WS, '');
}
function remove_whitespace(s) {
  return String(s).replace(WS_RUN, '');
}

/* str.lower(): both languages apply the full case mapping, final sigma included. */
function lower(s) {
  return s.toLowerCase();
}

/* Code point order, as Python compares strings (JavaScript compares UTF-16 units). */
function compare_strings(a, b) {
  if (a === b) return 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a.charCodeAt(i);
    const y = b.charCodeAt(i);
    if (x !== y) {
      const xs = x >= 0xd800 && x <= 0xdfff;
      const ys = y >= 0xd800 && y <= 0xdfff;
      if (xs !== ys) return xs ? 1 : -1;
      return x < y ? -1 : 1;
    }
  }
  return a.length < b.length ? -1 : a.length > b.length ? 1 : 0;
}

function code_point_len(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
    }
    n++;
  }
  return n;
}

/* ---------- numbers ---------- */

/* A value that Python holds as a float, so that it is written as one (2.0, not 2). */
class PyFloat {
  constructor(value) {
    this.value = value;
  }
}

/* The shortest repr of a float, as Python's float.__repr__ writes it. */
function float_repr(x) {
  if (Number.isNaN(x)) return 'nan';
  if (x === Infinity) return 'inf';
  if (x === -Infinity) return '-inf';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const sign = x < 0 ? '-' : '';
  const parts = Math.abs(x).toExponential().split('e');
  const digits = parts[0].replace('.', '');
  const e = parseInt(parts[1], 10);
  if (e >= -4 && e < 16) {
    if (e >= 0) {
      const whole = digits.slice(0, e + 1).padEnd(e + 1, '0');
      return sign + whole + '.' + (digits.slice(e + 1) || '0');
    }
    return sign + '0.' + '0'.repeat(-e - 1) + digits;
  }
  const mantissa = digits[0] + (digits.length > 1 ? '.' + digits.slice(1) : '');
  return sign + mantissa + 'e' + (e < 0 ? '-' : '+') + String(Math.abs(e)).padStart(2, '0');
}

/*
 * x written with `places` digits after the point, rounded half to even on the exact
 * binary value: what '%.Nf' % x and round(x, N) do in Python.
 */
function format_fixed(x, places) {
  if (!Number.isFinite(x)) return float_repr(x);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const hi = view.getUint32(0);
  const lo = view.getUint32(4);
  const negative = (hi >>> 31) === 1;
  const exponentBits = (hi >>> 20) & 0x7ff;
  let mantissa = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let exponent;
  if (exponentBits === 0) {
    exponent = -1074;
  } else {
    mantissa |= 1n << 52n;
    exponent = exponentBits - 1075;
  }
  const scale = 10n ** BigInt(places);
  let q;
  if (exponent >= 0) {
    q = (mantissa << BigInt(exponent)) * scale;
  } else {
    const num = mantissa * scale;
    const den = 1n << BigInt(-exponent);
    q = num / den;
    const r2 = (num % den) * 2n;
    if (r2 > den || (r2 === den && q % 2n === 1n)) q += 1n;
  }
  let s = q.toString();
  if (places > 0) {
    s = s.padStart(places + 1, '0');
    s = s.slice(0, s.length - places) + '.' + s.slice(s.length - places);
  }
  return (negative ? '-' : '') + s;
}

function py_round(x, places) {
  return Number(format_fixed(x, places));
}

/*
 * math.log(x), correctly rounded. Math.log is not: on about one input in fifteen it
 * is one unit in the last place away from what C libraries that round correctly
 * return, which changes a score's last digits. ln(x) is computed in 128-bit fixed
 * point from x = m * 2**k with m in [sqrt(1/2), sqrt(2)) and the series
 * ln(m) = 2 * atanh((m - 1) / (m + 1)), then rounded once to a double.
 */
const LOG_BITS = 128n;
const LOG_ONE = 1n << LOG_BITS;
function atanhFixed(num, den) {
  // atanh(num / den) in fixed point, for 0 <= num / den <= 0.2
  const z = (num << LOG_BITS) / den;
  const z2 = (z * z) >> LOG_BITS;
  let term = z;
  let sum = 0n;
  for (let k = 1n; term !== 0n; k += 2n) {
    sum += term / k;
    term = (term * z2) >> LOG_BITS;
  }
  return sum;
}
const LN2_FIXED = 2n * atanhFixed(1n, 3n);
function log(x) {
  if (Number.isNaN(x) || x < 0) throw new RangeError('math domain error');
  if (x === 0) throw new RangeError('math domain error');
  if (x === Infinity) return Infinity;
  if (x === 1) return 0;
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const hi = view.getUint32(0);
  const exponentBits = (hi >>> 20) & 0x7ff;
  let mantissa = (BigInt(hi & 0xfffff) << 32n) | BigInt(view.getUint32(4));
  let k;
  if (exponentBits === 0) {
    // subnormal: normalize the mantissa to 53 bits
    k = -1074;
    while (mantissa < 1n << 52n) {
      mantissa <<= 1n;
      k -= 1;
    }
    k += 52;
  } else {
    mantissa |= 1n << 52n;
    k = exponentBits - 1023;
  }
  // m = mantissa / 2**52 in [1, 2); move it into [sqrt(1/2), sqrt(2))
  let m = mantissa << (LOG_BITS - 52n);
  if (mantissa > 6369051672525773n) {
    // 6369051672525773 / 2**52 is just above sqrt(2)
    m >>= 1n;
    k += 1;
  }
  const lnm = 2n * (m >= LOG_ONE ? atanhFixed(m - LOG_ONE, m + LOG_ONE) : -atanhFixed(LOG_ONE - m, m + LOG_ONE));
  const fixed = lnm + BigInt(k) * LN2_FIXED;
  return Number(fixed) / 2 ** Number(LOG_BITS);
}

/* int(text) as argparse's type=int calls it. Returns null when Python raises. */
function parse_int(text) {
  const m = /^[\t\n\v\f\r ]*([+-]?)([0-9]+(?:_[0-9]+)*)[\t\n\v\f\r ]*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1] + m[2].replace(/_/g, ''));
  return Number.isSafeInteger(n) ? n : null;
}

/* Python's == between two JSON numbers that may be BigInt, Number or bool. */
function numbers_equal(a, b) {
  if (typeof a === 'boolean') a = a ? 1 : 0;
  if (typeof b === 'boolean') b = b ? 1 : 0;
  if (typeof a === 'bigint' || typeof b === 'bigint') {
    if (typeof a === 'number') {
      if (!Number.isInteger(a)) return false;
      a = BigInt(a);
    }
    if (typeof b === 'number') {
      if (!Number.isInteger(b)) return false;
      b = BigInt(b);
    }
    return typeof a === 'bigint' && typeof b === 'bigint' && a === b;
  }
  return typeof a === 'number' && typeof b === 'number' && a === b;
}

/* ---------- repr and str ---------- */

function str_repr(s) {
  const quote = s.indexOf("'") >= 0 && s.indexOf('"') < 0 ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += '\\' + ch;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += '\\x' + c.toString(16).padStart(2, '0');
    else if (c >= 0x80 && c < 0xa0) out += '\\x' + c.toString(16).padStart(2, '0');
    else if (c >= 0xd800 && c <= 0xdfff) out += '\\u' + c.toString(16).padStart(4, '0');
    else out += ch;
  }
  return out + quote;
}

/* str(value) for a value read from JSON. */
function py_str(v) {
  if (typeof v === 'string') return v;
  return py_repr(v);
}
function py_repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof PyFloat) return float_repr(v.value);
  if (typeof v === 'number') return Number.isInteger(v) && !Object.is(v, -0) ? String(v) : float_repr(v);
  if (typeof v === 'string') return str_repr(v);
  if (Array.isArray(v)) return '[' + v.map(py_repr).join(', ') + ']';
  return '{' + object_keys(v).map((k) => str_repr(k) + ': ' + py_repr(v[k])).join(', ') + '}';
}

/* ---------- JSON ---------- */

/* Objects whose keys JavaScript would reorder (array indexes) keep Python's order here. */
const ORDER = Symbol('keyOrder');
const INDEX_KEY = /^(?:0|[1-9][0-9]*)$/;

function isIndexKey(k) {
  return INDEX_KEY.test(k) && Number(k) < 4294967295;
}

function object_keys(obj) {
  const order = obj[ORDER];
  if (!order) return Object.keys(obj);
  const present = order.filter((k) => Object.prototype.hasOwnProperty.call(obj, k));
  const known = new Set(present);
  return present.concat(Object.keys(obj).filter((k) => !known.has(k)));
}

/* A plain object that remembers the order its keys were set in. */
function ordered_object(pairs) {
  const obj = Object.create(null);
  const keys = [];
  let needsOrder = false;
  for (const [k, v] of pairs) {
    if (!(k in obj)) keys.push(k);
    if (isIndexKey(k)) needsOrder = true;
    obj[k] = v;
  }
  if (needsOrder) Object.defineProperty(obj, ORDER, { value: keys, enumerable: false });
  return obj;
}

class JSONDecodeError extends Error {
  constructor(msg, doc, pos) {
    let line = 1;
    let lastNewline = -1;
    for (let i = 0; i < pos; i++) {
      if (doc.charCodeAt(i) === 10) {
        line++;
        lastNewline = i;
      }
    }
    const cpPos = code_point_len(doc.slice(0, pos));
    const col = lastNewline < 0 ? cpPos + 1 : cpPos - code_point_len(doc.slice(0, lastNewline + 1)) + 1;
    super(msg + ': line ' + line + ' column ' + col + ' (char ' + cpPos + ')');
    this.name = 'JSONDecodeError';
  }
}

const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_WS = /[ \t\n\r]*/y;
const STRING_CHUNK = /[^"\\\x00-\x1f]*/y;
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

/* json.loads: the Python reader, with integers past 2**53 kept exact as BigInt. */
function json_loads(doc) {
  if (doc.charCodeAt(0) === 0xfeff) throw new JSONDecodeError('Unexpected UTF-8 BOM (decode using utf-8-sig)', doc, 0);
  let pos = 0;

  function ws() {
    JSON_WS.lastIndex = pos;
    JSON_WS.exec(doc);
    pos = JSON_WS.lastIndex;
  }

  function parseString(start) {
    // pos is just after the opening quote at start
    let out = '';
    for (;;) {
      STRING_CHUNK.lastIndex = pos;
      const m = STRING_CHUNK.exec(doc);
      out += m[0];
      pos = STRING_CHUNK.lastIndex;
      if (pos >= doc.length) throw new JSONDecodeError('Unterminated string starting at', doc, start);
      const c = doc[pos];
      if (c === '"') {
        pos++;
        return out;
      }
      if (c !== '\\') throw new JSONDecodeError('Invalid control character at', doc, pos);
      pos++;
      const esc = doc[pos];
      if (esc === undefined) throw new JSONDecodeError('Unterminated string starting at', doc, start);
      if (esc !== 'u') {
        if (!(esc in ESCAPES)) throw new JSONDecodeError('Invalid \\escape', doc, pos - 1);
        out += ESCAPES[esc];
        pos++;
        continue;
      }
      // pos is at the "u"; Python wants its four digits and one more character after them.
      const hex = doc.slice(pos + 1, pos + 5);
      if (pos + 5 >= doc.length || !/^[0-9a-fA-F]{4}$/.test(hex)) throw new JSONDecodeError('Invalid \\uXXXX escape', doc, pos);
      let code = parseInt(hex, 16);
      pos += 5;
      if (code >= 0xd800 && code <= 0xdbff && doc[pos] === '\\' && doc[pos + 1] === 'u') {
        const hex2 = doc.slice(pos + 2, pos + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex2)) throw new JSONDecodeError('Invalid \\uXXXX escape', doc, pos + 1);
        const low = parseInt(hex2, 16);
        if (low >= 0xdc00 && low <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00);
          pos += 6;
        }
      }
      out += String.fromCodePoint(code);
    }
  }

  function value() {
    const c = doc[pos];
    if (c === '"') {
      const start = pos;
      pos++;
      return parseString(start);
    }
    if (c === '{') return object();
    if (c === '[') return array();
    if (c === 'n' && doc.startsWith('null', pos)) {
      pos += 4;
      return null;
    }
    if (c === 't' && doc.startsWith('true', pos)) {
      pos += 4;
      return true;
    }
    if (c === 'f' && doc.startsWith('false', pos)) {
      pos += 5;
      return false;
    }
    NUMBER.lastIndex = pos;
    const m = NUMBER.exec(doc);
    if (m) {
      pos = NUMBER.lastIndex;
      if (m[1] || m[2]) return Number(m[0]);
      const n = Number(m[0]);
      return Number.isSafeInteger(n) ? (Object.is(n, -0) ? 0 : n) : BigInt(m[0]);
    }
    if (c === 'N' && doc.startsWith('NaN', pos)) {
      pos += 3;
      return NaN;
    }
    if (c === 'I' && doc.startsWith('Infinity', pos)) {
      pos += 8;
      return Infinity;
    }
    if (c === '-' && doc.startsWith('-Infinity', pos)) {
      pos += 9;
      return -Infinity;
    }
    throw new JSONDecodeError('Expecting value', doc, pos);
  }

  function object() {
    pos++;
    const pairs = [];
    ws();
    if (doc[pos] === '}') {
      pos++;
      return ordered_object(pairs);
    }
    for (;;) {
      if (doc[pos] !== '"') throw new JSONDecodeError('Expecting property name enclosed in double quotes', doc, pos);
      const start = pos;
      pos++;
      const key = parseString(start);
      ws();
      if (doc[pos] !== ':') throw new JSONDecodeError("Expecting ':' delimiter", doc, pos);
      pos++;
      ws();
      pairs.push([key, value()]);
      ws();
      const c = doc[pos];
      pos++;
      if (c === '}') return ordered_object(pairs);
      if (c !== ',') throw new JSONDecodeError("Expecting ',' delimiter", doc, pos - 1);
      ws();
    }
  }

  function array() {
    pos++;
    const out = [];
    ws();
    if (doc[pos] === ']') {
      pos++;
      return out;
    }
    for (;;) {
      out.push(value());
      ws();
      const c = doc[pos];
      pos++;
      if (c === ']') return out;
      if (c !== ',') throw new JSONDecodeError("Expecting ',' delimiter", doc, pos - 1);
      ws();
    }
  }

  ws();
  const result = value();
  ws();
  if (pos !== doc.length) throw new JSONDecodeError('Extra data', doc, pos);
  return result;
}

const JSON_ESCAPE = /[\x00-\x1f\\"]/g;
const JSON_ESCAPE_ASCII = /[\\"]|[^ -~]/g;
const JSON_ESCAPE_MAP = { '\\': '\\\\', '"': '\\"', '\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t' };

function json_string(s, ensure_ascii) {
  const re = ensure_ascii ? JSON_ESCAPE_ASCII : JSON_ESCAPE;
  return '"' + s.replace(re, (c) => JSON_ESCAPE_MAP[c] || '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
}

/*
 * json.dumps(value, indent=, separators=, ensure_ascii=): the same text. Numbers
 * are written as Python ints unless wrapped in PyFloat.
 */
function json_dumps(value, { indent = null, separators = null, ensure_ascii = true } = {}) {
  const [itemSep, keySep] = separators || (indent !== null ? [',', ': '] : [', ', ': ']);

  function num(v) {
    if (Number.isNaN(v)) return 'NaN';
    if (v === Infinity) return 'Infinity';
    if (v === -Infinity) return '-Infinity';
    return float_repr(v);
  }

  function enc(v, level) {
    if (v === null || v === undefined) return 'null';
    if (v === true) return 'true';
    if (v === false) return 'false';
    if (typeof v === 'string') return json_string(v, ensure_ascii);
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof PyFloat) return num(v.value);
    if (typeof v === 'number') return Number.isInteger(v) && !Object.is(v, -0) ? String(v) : num(v);
    const isArray = Array.isArray(v);
    const items = isArray
      ? v.map((x) => enc(x, level + 1))
      : object_keys(v).map((k) => json_string(k, ensure_ascii) + keySep + enc(v[k], level + 1));
    const open = isArray ? '[' : '{';
    const close = isArray ? ']' : '}';
    if (!items.length) return open + close;
    if (indent === null) return open + items.join(itemSep) + close;
    const inner = '\n' + ' '.repeat(indent * (level + 1));
    return open + inner + items.join(itemSep + inner) + '\n' + ' '.repeat(indent * level) + close;
  }

  return enc(value, 0);
}

/* ---------- text files ---------- */

function universal_newlines(text) {
  return text.indexOf('\r') >= 0 ? text.replace(/\r\n?/g, '\n') : text;
}

class UnicodeDecodeError extends Error {}

/* Where strict UTF-8 decoding fails, described as Python's codec describes it. */
function utf8Problem(bytes) {
  const n = bytes.length;
  let i = 0;
  while (i < n) {
    const b = bytes[i];
    if (b < 0x80) {
      i++;
      continue;
    }
    let need;
    let lowNext = 0x80;
    let highNext = 0xbf;
    if (b >= 0xc2 && b <= 0xdf) need = 1;
    else if (b >= 0xe0 && b <= 0xef) {
      need = 2;
      if (b === 0xe0) lowNext = 0xa0;
      if (b === 0xed) highNext = 0x9f;
    } else if (b >= 0xf0 && b <= 0xf4) {
      need = 3;
      if (b === 0xf0) lowNext = 0x90;
      if (b === 0xf4) highNext = 0x8f;
    } else {
      return [i, i, 'invalid start byte', b];
    }
    for (let k = 1; k <= need; k++) {
      if (i + k >= n) {
        return k === 1 ? [i, i, 'unexpected end of data', b] : [i, i + k - 1, 'unexpected end of data', b];
      }
      const c = bytes[i + k];
      const lo = k === 1 ? lowNext : 0x80;
      const hi = k === 1 ? highNext : 0xbf;
      if (c < lo || c > hi) {
        return k === 1 ? [i, i, 'invalid continuation byte', b] : [i, i + k - 1, 'invalid continuation byte', b];
      }
    }
    i += need + 1;
  }
  return null;
}

const STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const LENIENT = new TextDecoder('utf-8', { fatal: false, ignoreBOM: true });

/* open(path, encoding="utf-8").read(): strict, with universal newlines. */
function read_text(path) {
  const bytes = fs.readFileSync(path);
  try {
    return universal_newlines(STRICT.decode(bytes));
  } catch (e) {
    const p = utf8Problem(bytes);
    if (!p) throw e;
    const [start, end, reason, byte] = p;
    const where = start === end
      ? "can't decode byte 0x" + byte.toString(16).padStart(2, '0') + ' in position ' + start
      : "can't decode bytes in position " + start + '-' + end;
    throw new UnicodeDecodeError("'utf-8' codec " + where + ': ' + reason);
  }
}

/* open(path, encoding="utf-8", errors="replace").read() */
function read_text_replace(path) {
  return universal_newlines(LENIENT.decode(fs.readFileSync(path)));
}

/* The line ending Python's text files and streams write for "\n". */
const LINESEP = IS_WIN ? '\r\n' : '\n';
function text_out(s) {
  return IS_WIN ? s.replace(/\n/g, '\r\n') : s;
}

/* ---------- OSError text ---------- */

const STRERROR = {
  EPERM: 'Operation not permitted',
  ENOENT: 'No such file or directory',
  EIO: 'Input/output error',
  EACCES: 'Permission denied',
  EEXIST: 'File exists',
  ENOTDIR: 'Not a directory',
  EISDIR: 'Is a directory',
  EINVAL: 'Invalid argument',
  EMFILE: 'Too many open files',
  ENAMETOOLONG: 'File name too long',
  ELOOP: 'Too many levels of symbolic links',
};

/* str(e) for the OSError Python's open() raises on `filename`. */
function os_error_text(err, filename) {
  if (err instanceof UnicodeDecodeError || err instanceof JSONDecodeError) return err.message;
  let code = err && err.code;
  if (IS_WIN && code === 'EISDIR') code = 'EACCES';
  const errno = code && os.constants.errno[code];
  if (errno && STRERROR[code]) return '[Errno ' + errno + '] ' + STRERROR[code] + ': ' + str_repr(filename);
  return (err && err.message) || String(err);
}

/* ---------- running as a program ---------- */

/* The exit status a program asks for, as Python's sys.exit(code). */
class SystemExit extends Error {
  constructor(code = 0) {
    super('exit ' + code);
    this.name = 'SystemExit';
    this.code = code === null || code === undefined ? 0 : code;
  }
}

/*
 * Runs main(argv, io) as this process: io.out() and io.err() collect what it
 * writes, its return value or SystemExit is the exit status, and an exception it
 * did not catch is written to standard error with exit status 1. What main
 * writes reaches the streams with Python's line endings (text_out).
 */
function run_cli(main, { argv = process.argv.slice(2) } = {}) {
  const out = [];
  const err = [];
  const io = { argv, env: process.env, out: (t) => out.push(String(t)), err: (t) => err.push(String(t)) };
  let code = 0;
  try {
    const got = main(argv, io);
    code = typeof got === 'number' ? got : 0;
  } catch (e) {
    if (e instanceof SystemExit) {
      if (typeof e.code === 'number') code = e.code;
      else {
        err.push(String(e.code) + '\n');
        code = 1;
      }
    } else {
      err.push(String((e && e.stack) || e) + '\n');
      code = 1;
    }
  }
  // Python's standard streams are text files: on Windows each "\n" goes out as "\r\n".
  if (out.length) fs.writeSync(1, text_out(out.join('')));
  if (err.length) fs.writeSync(2, text_out(err.join('')));
  process.exitCode = code;
  return code;
}

/* ---------- os.path ---------- */

const posixpath = {
  sep: '/',
  isabs(p) {
    return p.startsWith('/');
  },
  join(a, ...rest) {
    let path = a;
    for (const b of rest) {
      if (b.startsWith('/')) path = b;
      else if (!path || path.endsWith('/')) path += b;
      else path += '/' + b;
    }
    return path;
  },
  split(p) {
    const i = p.lastIndexOf('/') + 1;
    let head = p.slice(0, i);
    const tail = p.slice(i);
    if (head && head !== '/'.repeat(head.length)) head = head.replace(/\/+$/, '');
    return [head, tail];
  },
  normpath(p) {
    if (!p) return '.';
    let initial = p.startsWith('/') ? 1 : 0;
    if (initial && p.startsWith('//') && !p.startsWith('///')) initial = 2;
    const out = [];
    for (const comp of p.split('/')) {
      if (!comp || comp === '.') continue;
      if (comp !== '..' || (!initial && !out.length) || (out.length && out[out.length - 1] === '..')) out.push(comp);
      else if (out.length) out.pop();
    }
    const s = '/'.repeat(initial) + out.join('/');
    return s || '.';
  },
  abspath(p) {
    return posixpath.normpath(posixpath.isabs(p) ? p : posixpath.join(process.cwd(), p));
  },
  expanduser(p) {
    if (!p.startsWith('~')) return p;
    let i = p.indexOf('/', 1);
    if (i < 0) i = p.length;
    let home;
    let me = null;
    try {
      me = os.userInfo();
    } catch (e) {
      me = null;
    }
    if (i === 1) {
      if (process.env.HOME !== undefined) home = process.env.HOME;
      else if (me) home = me.homedir;
      else return p;
    } else {
      // Only the current user's entry is known without a password database lookup.
      if (!me || p.slice(1, i) !== me.username) return p;
      home = me.homedir;
    }
    home = home.replace(/\/+$/, '');
    return home + p.slice(i) || '/';
  },
  /* os.path.realpath(p) with strict=False: missing parts are kept as written. */
  realpath(p) {
    const seen = new Map();
    const [result] = posixJoinReal('', p, seen);
    return posixpath.abspath(result);
  },
};

function posixJoinReal(path, rest, seen) {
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
        const [head, tail] = posixpath.split(path);
        path = head;
        if (tail === '..') path = posixpath.join(path, '..', '..');
      } else {
        path = '..';
      }
      continue;
    }
    const newpath = posixpath.join(path, name);
    let st = null;
    try {
      st = fs.lstatSync(newpath);
    } catch (e) {
      st = null;
    }
    if (!st || !st.isSymbolicLink()) {
      path = newpath;
      continue;
    }
    if (seen.has(newpath)) {
      const known = seen.get(newpath);
      if (known !== null) {
        path = known;
        continue;
      }
      return [posixpath.join(newpath, rest), false];
    }
    seen.set(newpath, null);
    let target;
    try {
      target = fs.readlinkSync(newpath);
    } catch (e) {
      path = newpath;
      seen.delete(newpath);
      continue;
    }
    const [resolved, ok] = posixJoinReal(path, target, seen);
    if (!ok) return [posixpath.join(resolved, rest), false];
    seen.set(newpath, resolved);
    path = resolved;
  }
  return [path, true];
}

function ntSplitdrive(p) {
  if (p.length >= 2) {
    const norm = p.replace(/\//g, '\\');
    if (norm.startsWith('\\\\') && norm[2] !== '\\') {
      const index = norm.indexOf('\\', 2);
      if (index < 0) return [p, ''];
      let index2 = norm.indexOf('\\', index + 1);
      if (index2 < 0) index2 = p.length;
      return [p.slice(0, index2), p.slice(index2)];
    }
    if (norm[1] === ':') return [p.slice(0, 2), p.slice(2)];
  }
  return ['', p];
}

const ntpath = {
  sep: '\\',
  isabs(p) {
    const s = p.replace(/\//g, '\\');
    if (s.startsWith('\\\\?\\')) return true;
    const rest = ntSplitdrive(s)[1];
    return rest.length > 0 && rest[0] === '\\';
  },
  join(a, ...rest) {
    let [resultDrive, resultPath] = ntSplitdrive(a);
    for (const p of rest) {
      const [pDrive, pPath] = ntSplitdrive(p);
      if (pPath && '\\/'.includes(pPath[0])) {
        if (pDrive || !resultDrive) resultDrive = pDrive;
        resultPath = pPath;
        continue;
      } else if (pDrive && pDrive !== resultDrive) {
        if (pDrive.toLowerCase() !== resultDrive.toLowerCase()) {
          resultDrive = pDrive;
          resultPath = pPath;
          continue;
        }
        resultDrive = pDrive;
      }
      if (resultPath && !'\\/'.includes(resultPath[resultPath.length - 1])) resultPath += '\\';
      resultPath += pPath;
    }
    if (resultPath && !'\\/'.includes(resultPath[0]) && resultDrive && resultDrive.slice(-1) !== ':') {
      return resultDrive + '\\' + resultPath;
    }
    return resultDrive + resultPath;
  },
  split(p) {
    const [d, rest] = ntSplitdrive(p);
    let i = rest.length;
    while (i && !'\\/'.includes(rest[i - 1])) i--;
    let head = rest.slice(0, i);
    const tail = rest.slice(i);
    const stripped = head.replace(/[\\/]+$/, '');
    head = stripped || head;
    return [d + head, tail];
  },
  abspath(p) {
    return nodePath.win32.resolve(p);
  },
  expanduser(p) {
    if (!p.startsWith('~')) return p;
    let i = 1;
    while (i < p.length && !'\\/'.includes(p[i])) i++;
    let home;
    if (process.env.USERPROFILE !== undefined) home = process.env.USERPROFILE;
    else if (process.env.HOMEPATH === undefined) return p;
    else home = ntpath.join(process.env.HOMEDRIVE || '', process.env.HOMEPATH);
    if (i !== 1) {
      const target = p.slice(1, i);
      const current = process.env.USERNAME;
      if (target !== current) {
        if (current !== ntpath.split(home)[1]) return p;
        home = ntpath.join(ntpath.split(home)[0], target);
      }
    }
    return home + p.slice(i);
  },
  realpath(p) {
    let path = nodePath.win32.resolve(p);
    let tail = '';
    for (;;) {
      try {
        let real = fs.realpathSync.native(path);
        if (real.startsWith('\\\\?\\UNC\\')) real = '\\\\' + real.slice(8);
        else if (real.startsWith('\\\\?\\')) real = real.slice(4);
        return tail ? ntpath.join(real, tail) : real;
      } catch (e) {
        const [head, name] = ntpath.split(path);
        if (!name || head === path) return tail ? ntpath.join(path, tail) : path;
        tail = tail ? ntpath.join(name, tail) : name;
        path = head;
      }
    }
  },
};

const ospath = IS_WIN ? ntpath : posixpath;
ospath.dirname = (p) => ospath.split(p)[0];
ospath.basename = (p) => ospath.split(p)[1];

function statOrNull(p) {
  try {
    return fs.statSync(p);
  } catch (e) {
    return null;
  }
}
ospath.isdir = (p) => {
  const st = statOrNull(p);
  return !!st && st.isDirectory();
};
ospath.exists = (p) => statOrNull(p) !== null;

module.exports = {
  IS_WIN,
  ws_split,
  strip,
  lstrip,
  rstrip,
  remove_whitespace,
  lower,
  compare_strings,
  code_point_len,
  PyFloat,
  float_repr,
  format_fixed,
  py_round,
  log,
  parse_int,
  numbers_equal,
  str_repr,
  py_str,
  py_repr,
  ORDER,
  ordered_object,
  object_keys,
  JSONDecodeError,
  json_loads,
  json_dumps,
  SystemExit,
  run_cli,
  universal_newlines,
  UnicodeDecodeError,
  read_text,
  read_text_replace,
  LINESEP,
  text_out,
  os_error_text,
  posixpath,
  ntpath,
  ospath,
};
