// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/refresh-work-plan.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Before an automatic compaction, ask for the descriptions of the `doing` rows to be brought up to date.
 *
 * A compaction replaces the conversation with a summary, and a summary keeps coverage rather than emphasis: it is ordered
 * by kind - intent, concepts, files, errors - with the current work near the end, and it retells verdicts instead of
 * stating them. What the next turn needs in order to carry on is narrower than that and has to be written for that moment:
 * for each row being worked on, the exact next step, what not to do, and the user's own words that are written nowhere
 * else. The `detail` of the row is where that goes, and the plan is what gets read after the compaction (see
 * resume-work-plan.py).
 *
 * The moment to write it cannot be seen from inside the conversation: how full the context is lives in the client's status
 * line and is never put in front of the model. So this measures it from the transcript and speaks when it crosses a mark.
 *
 * Several marks per window
 * ------------------------
 * Three for each window size, arranged around its compaction line - see MARKS_ANY_WINDOW for the arithmetic. One mark
 * alone can be stepped over: a single batch of tool results can carry a session from below a mark to past the compaction
 * line. Two sit before the line. A fast climb trips the earlier one, and a slow climb goes on to the later one and gets a
 * fresher update. The third sits after the line, for a compaction that arrives late.
 *
 * Each mark fires once. A compaction is detected when the measured context drops below a mark that has already fired: the
 * marks then reset and fire again on the next climb. If a mark fired and the plan has not been written since while a row
 * is `doing`, the reminder is repeated once at the end of the turn, because the point is to have the plan current before
 * the client compacts. It is repeated only once because a Stop hook's output keeps the turn from ending: repeating it at
 * every Stop would add another model call on a nearly full context each time, up to the eight in a row the client allows
 * before it overrides the hook.
 *
 * Context size is the newest model call's usage plus the tool results written after it, which no call has carried yet.
 * Those are counted by what the results say, at four bytes a token; the transcript line they sit on also carries the
 * client's own copy of each and JSON's escaping, about four times as much again. When the newest call is further back than
 * the hook reads, the last context it measured, kept in the state file, stands in for the one it cannot see. That happens
 * only when tool results alone fill that much of the transcript, the fastest the context can grow.
 *
 * This does not try to trigger the compaction. A hook can post nothing into a session's input channel, and /compact only
 * behaves as a command when it arrives through that one; the client's own scheduler can, but it is off in the panel
 * entrypoint and its lock is per working directory, so with several sessions under one directory only the first one's
 * tasks ever run. It is not needed either: the marks sit before the line, so the plan is current when the client compacts
 * on its own, and the client resumes the conversation afterwards by itself.
 *
 * Two events
 * ----------
 * Stop runs once, when the turn hands control back, and a turn can make dozens of model calls before that, enough to be
 * compacted more than once. So PostToolBatch checks inside the turn too, but it only asks for the update. Whether the plan
 * was written after the request can be judged only once the turn is over, so only Stop repeats the request.
 *
 * A conversation with no plan hears nothing from this. Whether one should keep a plan is the end-of-turn hook's call
 * (nudge-work-plan.py), made once and only for a conversation that branches; a worker handed one task that happens to read
 * a lot is exactly what that hook's thresholds keep it from bothering.
 *
 * Fail open on everything: a hook that runs after every batch must never be the reason a session stops working.
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { PyFloat, json_dumps, json_loads, run_cli } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['MAX_DETAIL_CHARS', 'MAX_DETAIL_LINES', 'TAIL_MAX', 'WATERMARK_SUFFIX', 'any_in', 'latest_reply_matches',
  'listed', 'open_tail', 'plan_file', 'read_payload', 'row_command', 'settings', 'side_file', 'usage_of', 'write_quietly'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than surfacing as
   a TypeError that main()'s fail-open would swallow. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  MAX_DETAIL_CHARS, MAX_DETAIL_LINES, TAIL_MAX, WATERMARK_SUFFIX, any_in, latest_reply_matches, listed, open_tail, plan_file,
  read_payload, row_command, settings, side_file, usage_of, write_quietly,
} = planPath;

/* --- The few Python semantics the code below relies on ------------------------------------------------------------ */

class ValueError extends Error {
  constructor(message) { super(message); this.name = 'ValueError'; }
}
class AttributeError extends Error {
  constructor(message) { super(message); this.name = 'AttributeError'; }
}
class KeyError extends Error {
  constructor(message) { super(message); this.name = 'KeyError'; }
}
/* What reading a file as UTF-8 raised on bytes that are not UTF-8; a ValueError, as in Python. */
class UnicodeDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'UnicodeDecodeError'; }
}

const ON_WINDOWS = process.platform === 'win32';
const SEPS = ON_WINDOWS ? '\\/' : '/';

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number' || typeof v === 'bigint') return typeof v === 'bigint' || Number.isInteger(v) ? 'int' : 'float';
  if (v instanceof PyFloat) return 'float';
  if (Array.isArray(v)) return 'list';
  if (v instanceof Set) return 'set';
  if (Buffer.isBuffer(v)) return 'bytes';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Set) && !Buffer.isBuffer(v)
  && !(v instanceof PyFloat);

/* Whether Python takes `v` as true: None, False, zero and every empty string, list, dict or set are false. */
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'bigint') return v !== 0n;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v) || Buffer.isBuffer(v)) return v.length > 0;
  if (v instanceof Set || v instanceof Map) return v.size > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

/* dict.get(key, default) on a parsed JSON object, which holds only its own keys. */
const dictGet = (d, key, fallback = null) => (Object.prototype.hasOwnProperty.call(d, key) ? d[key] : fallback);

/* (v or {}).get(key): None for a false `v`, and the AttributeError Python raised for a true one that is not a dict. */
function orEmptyGet(v, key) {
  if (!truthy(v)) return null;
  if (!isDict(v)) throw new AttributeError(`'${typeName(v)}' object has no attribute 'get'`);
  return dictGet(v, key);
}

/* env.get(key, fallback) on a mapping of the environment. */
const envGet = (env, key, fallback = null) => (Object.prototype.hasOwnProperty.call(env, key) && env[key] !== undefined ? env[key] : fallback);

/* An options object given last for the parameters `names`: a plain object with at least one key, all of them names. */
function named(args, names) {
  const last = args[args.length - 1];
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) return [args.slice(0, -1), last];
  }
  return [args, {}];
}
/* `args` bound to `names` in order, then from a last options object; null for what neither gives. */
function bind(args, names) {
  const [given, opts] = named(args, names);
  return names.map((k, i) => (i < given.length && given[i] !== undefined ? given[i] : k in opts ? opts[k] : null));
}

/* The characters str.isspace() is true of; str.strip() and str.split() take these as whitespace. */
const PY_SPACE = new Set('\t\n\u000b\f\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000');
/* The same characters as the inside of a regular expression's class. */
const SPACE_CLASS = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';

/* str.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && PY_SPACE.has(s[i])) i += 1;
  while (j > i && PY_SPACE.has(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

const DECIMAL = /^\p{Nd}$/u;
/* The characters str.isdigit() is true of besides the decimal digits: superscripts, circled digits and the like. */
const DIGIT_ONLY = [[0xb2, 0xb3], [0xb9, 0xb9], [0x1369, 0x1371], [0x19da, 0x19da], [0x2070, 0x2070], [0x2074, 0x2079],
  [0x2080, 0x2089], [0x2460, 0x2468], [0x2474, 0x247c], [0x2488, 0x2490], [0x24ea, 0x24ea], [0x24f5, 0x24fd],
  [0x24ff, 0x24ff], [0x2776, 0x277e], [0x2780, 0x2788], [0x278a, 0x2792], [0x10a40, 0x10a43], [0x10e60, 0x10e68],
  [0x11052, 0x1105a], [0x1f100, 0x1f10a]];

/* The value of decimal digit `cp`, or -1. Unicode keeps every script's digits in runs of ten from zero. */
function decimalValue(cp) {
  if (!DECIMAL.test(String.fromCodePoint(cp))) return -1;
  let k = 0;
  while (cp - k - 1 >= 0 && DECIMAL.test(String.fromCodePoint(cp - k - 1))) k += 1;
  return k % 10;
}

/* str.isdigit(). */
function isdigit(s) {
  const cps = [...s].map((c) => c.codePointAt(0));
  return cps.length > 0 && cps.every((cp) => decimalValue(cp) >= 0 || DIGIT_ONLY.some(([a, b]) => cp >= a && cp <= b));
}

/* What int() and float() read of `s`: each whitespace character as a space, each decimal digit as its ASCII digit,
   and the rest cut at the first other character past ASCII, which stands as "?" so that nothing reads it. */
function asciiNumber(s) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (cp < 127) out += ch;
    else if (PY_SPACE.has(ch)) out += ' ';
    else {
      const d = decimalValue(cp);
      if (d < 0) return `${out}?`;
      out += String(d);
    }
  }
  return out;
}

/* The integer written as `digits`: a number while it is exact as one, else a BigInt, as Python's int is exact at any size. */
function intOf(digits) {
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : BigInt(digits);
}

/* a + b and a - b for integers that may be BigInts. */
const big = (a, b) => typeof a === 'bigint' || typeof b === 'bigint';
const add = (a, b) => (big(a, b) ? BigInt(a) + BigInt(b) : a + b);
const sub = (a, b) => (big(a, b) ? BigInt(a) - BigInt(b) : a - b);
/* a % n for a positive n: the result has the sign of n. */
const mod = (a, n) => ((a % n) + n) % n;
/* Python's order for numbers, BigInt or not. */
const numCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const NOT_PRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;

/* repr(s) of a str. */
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

/* repr(v) and str(v) of a value loads() gave, or one of the arguments a caller gave: there a whole number stands for an
   int, a PyFloat for a float. */
function pyRepr(v) {
  if (typeof v === 'string') return reprStr(v);
  return pyStr(v);
}
function pyStr(v) {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'bigint') return String(v);
  if (v instanceof PyFloat) return floatRepr(v.value);
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return floatRepr(v);
    return Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString();
  }
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (v instanceof Set) return v.size ? `{${[...v].map(pyRepr).join(', ')}}` : 'set()';
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* "%d" % n. */
function pyD(n) {
  if (n instanceof PyFloat) return pyD(n.value);
  if (typeof n === 'bigint') return String(n);
  if (typeof n === 'boolean') return n ? '1' : '0';
  if (typeof n === 'number') {
    if (Number.isNaN(n)) throw new ValueError('cannot convert float NaN to integer');
    if (!Number.isFinite(n)) throw new Error('cannot convert float infinity to integer');
    const t = Math.trunc(n);
    return Math.abs(t) < 1e21 ? String(t === 0 ? 0 : t) : BigInt(t).toString();
  }
  throw new TypeError(`%d format: a number is required, not ${typeName(n)}`);
}

/* "%.<digits>f" % x: the exact value of the double, rounded half to even, as Python formats it. */
function fixed(x, digits) {
  const v = typeof x === 'bigint' || typeof x === 'boolean' || x instanceof PyFloat ? Number(x) : x;
  if (typeof v !== 'number') throw new TypeError(`must be real number, not ${typeName(x)}`);
  if (Number.isNaN(v)) return 'nan';
  if (!Number.isFinite(v)) return v > 0 ? 'inf' : '-inf';
  const neg = v < 0 || Object.is(v, -0);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(v));
  const hi = view.getUint32(0);
  const exp = (hi >>> 20) & 0x7ff;
  let mant = (BigInt(hi & 0xfffff) << 32n) | BigInt(view.getUint32(4));
  let e = -1074;
  if (exp) {
    mant |= 1n << 52n;
    e = exp - 1075;
  }
  const scale = 10n ** BigInt(digits);
  let q;
  if (e >= 0) q = (mant << BigInt(e)) * scale;
  else {
    const k = BigInt(-e);
    const num = mant * scale;
    q = num >> k;
    const r = num - (q << k);
    const half = 1n << (k - 1n);
    if (r > half || (r === half && (q & 1n) === 1n)) q += 1n;
  }
  const s = q.toString().padStart(digits + 1, '0');
  return (neg ? '-' : '') + (digits ? `${s.slice(0, -digits)}.${s.slice(-digits)}` : s);
}

/* format(n, ","): the digits of a whole number in groups of three, or a float's repr with its whole part grouped. */
function commas(n) {
  let s = typeof n === 'number' && !Number.isInteger(n) ? floatRepr(n) : pyStr(n);
  if (n instanceof PyFloat && !Number.isFinite(n.value)) return s;
  let sign = '';
  if (s.startsWith('-')) {
    sign = '-';
    s = s.slice(1);
  }
  const m = /^(\d+)(.*)$/.exec(s);
  if (!m) return sign + s;
  return sign + m[1].replace(/\B(?=(\d{3})+$)/g, ',') + m[2];
}

/* float(v): a number as it is, a string read as Python reads it, the ValueError or TypeError Python raised otherwise. */
function floatOf(v) {
  if (typeof v === 'number') return v;
  if (v instanceof PyFloat) return v.value;
  if (typeof v === 'boolean') return Number(v);
  if (typeof v === 'bigint') return Number(v);
  if (typeof v !== 'string') throw new TypeError(`float() argument must be a string or a number, not '${typeName(v)}'`);
  const fail = () => new ValueError(`could not convert string to float: ${reprStr(v)}`);
  let t = asciiNumber(v);
  if (t.includes('_')) {
    if (/(^|[^0-9])_|_([^0-9]|$)/.test(t)) throw fail();
    t = t.replace(/_/g, '');
  }
  t = t.replace(/^[ \t\n\v\f\r]+/, '').replace(/[ \t\n\v\f\r]+$/, '');
  const m = /^([+-]?)(?:(inf(?:inity)?)|(nan)|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?))$/i.exec(t);
  if (!m) throw fail();
  if (m[2]) return m[1] === '-' ? -Infinity : Infinity;
  if (m[3]) return NaN;
  return Number(m[1] + m[4]);
}

/* int(s) of a str, base 10. */
function intOfText(s) {
  const m = /^[ \t\n\v\f\r]*([+-]?)(\d(?:_?\d)*)[ \t\n\v\f\r]*$/.exec(asciiNumber(s));
  if (!m) throw new ValueError(`invalid literal for int() with base 10: ${[...reprStr(s)].slice(0, 200).join('')}`);
  return intOf(m[1] + m[2].replace(/_/g, ''));
}

/* The first line of `text` that `re` matches, as re.search() with re.M finds it for a pattern that stays on one line:
   only "\n" ends a line there. */
function searchLines(re, text) {
  for (const line of text.split('\n')) {
    const m = re.exec(line);
    if (m) return m;
  }
  return null;
}

/* Whether `e` is what Python raised as an OSError: an error of the system, which carries its number. */
const isOSError = (e) => Boolean(e) && typeof e.errno === 'number' && typeof e.code === 'string';
/* The OSError subclass, number and words Python gave for the errors of the system a file's open or read meets. */
const OS_ERRORS = {
  EPERM: [1, 'PermissionError', 'Operation not permitted'],
  ENOENT: [2, 'FileNotFoundError', 'No such file or directory'],
  EACCES: [13, 'PermissionError', 'Permission denied'],
  ENOTDIR: [20, 'NotADirectoryError', 'Not a directory'],
  EISDIR: [21, 'IsADirectoryError', 'Is a directory'],
  ENAMETOOLONG: [36, 'OSError', 'File name too long'],
  ELOOP: [40, 'OSError', 'Too many levels of symbolic links'],
};
/* Error `e` of the system, met on `filename`, as the OSError Python raised for it: its class name and its
   "[Errno n] words: 'filename'". An error not in OS_ERRORS is left as it is. */
function osError(e, filename) {
  const known = isOSError(e) && OS_ERRORS[e.code];
  if (!known) return e;
  const number = ON_WINDOWS ? known[0] : Math.abs(e.errno);
  const err = new Error(`[Errno ${number}] ${known[2]}: ${reprStr(filename)}`);
  err.name = known[1];
  err.errno = e.errno;
  err.code = e.code;
  return err;
}
/* Whether `e` is what opening a path with a NUL in it raises, a ValueError in Python. */
const isNulPath = (e) => Boolean(e) && e.code === 'ERR_INVALID_ARG_VALUE';

const STRICT = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const LENIENT = new TextDecoder('utf-8', { ignoreBOM: true });

/* The UnicodeDecodeError Python's UTF-8 codec raised for `b`: the first byte, or bytes, it could not decode, and why. */
function decodeError(b) {
  const cont = (x) => x >= 0x80 && x <= 0xbf;
  const n = b.length;
  let i = 0;
  while (i < n) {
    const c = b[i];
    let k;
    if (c < 0x80) { i += 1; continue; }
    if (c < 0xc2) k = 1;
    else if (c < 0xe0) {
      if (n - i < 2) k = 0;
      else if (!cont(b[i + 1])) k = 2;
      else { i += 2; continue; }
    } else if (c < 0xf0) {
      const c2 = b[i + 1];
      if (n - i < 2) k = 0;
      else if (!cont(c2) || (c === 0xe0 && c2 < 0xa0) || (c === 0xed && c2 >= 0xa0)) k = 2;
      else if (n - i < 3) k = 0;
      else if (!cont(b[i + 2])) k = 3;
      else { i += 3; continue; }
    } else if (c < 0xf5) {
      const c2 = b[i + 1];
      if (n - i < 2) k = 0;
      else if (!cont(c2) || (c === 0xf0 && c2 < 0x90) || (c === 0xf4 && c2 >= 0x90)) k = 2;
      else if (n - i < 3) k = 0;
      else if (!cont(b[i + 2])) k = 3;
      else if (n - i < 4) k = 0;
      else if (!cont(b[i + 3])) k = 4;
      else { i += 4; continue; }
    } else k = 1;
    const reason = k === 0 ? 'unexpected end of data' : k === 1 ? 'invalid start byte' : 'invalid continuation byte';
    const end = k === 0 ? n : k === 1 ? i + 1 : i + k - 1;
    return new UnicodeDecodeError(end - i === 1
      ? `'utf-8' codec can't decode byte 0x${b[i].toString(16).padStart(2, '0')} in position ${i}: ${reason}`
      : `'utf-8' codec can't decode bytes in position ${i}-${end - 1}: ${reason}`);
  }
  return new UnicodeDecodeError("'utf-8' codec can't decode the data");
}

/* open(path, encoding="utf-8").read(): bytes that are not UTF-8 raise, and "\r\n" and "\r" read as "\n". */
function readText(p) {
  const raw = fs.readFileSync(p);
  let text;
  try { text = STRICT.decode(raw); } catch (_) { throw decodeError(raw); }
  return text.replace(/\r\n?/g, '\n');
}

/* os.path.join(a, ...parts), which joins the parts as they are given. */
function osJoin(a, ...parts) {
  if (typeof a !== 'string') throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(a)}`);
  if (!ON_WINDOWS) {
    let out = a;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  const splitdrive = (p) => {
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
  };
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

/* os.path.expanduser("~"). */
function homeDir() {
  const env = process.env;
  if (ON_WINDOWS) {
    if ('USERPROFILE' in env) return env.USERPROFILE;
    if (!('HOMEPATH' in env)) return '~';
    return osJoin('HOMEDRIVE' in env ? env.HOMEDRIVE : '', env.HOMEPATH);
  }
  let userhome;
  if ('HOME' in env) userhome = env.HOME;
  else {
    try { userhome = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return userhome.replace(/\/+$/, '') || '/';
}

/* os.path.getmtime(p), worked out from the nanoseconds as Python works it out. */
function mtimeOf(p) {
  const ns = fs.statSync(p, { bigint: true }).mtimeNs;
  let sec = ns / 1000000000n;
  let frac = ns % 1000000000n;
  if (frac < 0n) {
    sec -= 1n;
    frac += 1000000000n;
  }
  return Number(sec) + Number(frac) * 1e-9;
}

/* os.path.isfile(p). */
function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}

/* What json.loads raised for a document its decoder refuses: JSONDecodeError, a ValueError. */
class Refused extends ValueError {
  constructor(message) { super(message); this.name = 'JSONDecodeError'; }
}

const WS = /[ \t\n\r]*/y;
const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const PLAIN = /[^"\\\x00-\x1f]*/y;
const HEX4 = /^[0-9A-Fa-f]{4}$/;
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => new PyFloat(NaN)],
  ['Infinity', () => new PyFloat(Infinity)], ['-Infinity', () => new PyFloat(-Infinity)]];

/* json.loads(s): the document `s` holds, or a Refused for one Python's decoder refuses. A number with a fraction or an
   exponent, and NaN, Infinity and -Infinity, come back as PyFloat, a whole number written without either as a number,
   so that what is read here is told apart as Python tells it (str() of 5.0 is "5.0", and 5.0 is no int). */
function loads(s) {
  if (typeof s !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${typeName(s)}`);
  if (s.startsWith('\ufeff')) throw new Refused('Unexpected UTF-8 BOM (decode using utf-8-sig)');
  let i = 0;
  const skip = () => { WS.lastIndex = i; WS.exec(s); i = WS.lastIndex; };
  const refuse = (what) => { throw new Refused(what); };
  const string = () => {
    i += 1;
    let out = '';
    for (;;) {
      PLAIN.lastIndex = i;
      PLAIN.exec(s);
      out += s.slice(i, PLAIN.lastIndex);
      i = PLAIN.lastIndex;
      const ch = s[i];
      if (ch === '"') { i += 1; return out; }
      if (ch !== '\\') refuse(ch === undefined ? 'Unterminated string' : 'Invalid control character');
      const e = s[i + 1];
      if (e === 'u') {
        const h = s.slice(i + 2, i + 6);
        if (!HEX4.test(h)) refuse('Invalid \\uXXXX escape');
        out += String.fromCharCode(parseInt(h, 16));
        i += 6;
      } else if (e !== undefined && Object.prototype.hasOwnProperty.call(ESCAPES, e)) {
        out += ESCAPES[e];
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
        const v = value();
        if (k === '__proto__') Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
        else o[k] = v;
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
    for (const [word, make] of CONSTANTS) if (s.startsWith(word, i)) { i += word.length; return make(); }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(s);
    if (!m) refuse('Expecting value');
    i = NUMBER.lastIndex;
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

/* json.loads(line), or undefined when its decoder refuses the line. */
function parsedLine(line) {
  try { return loads(line); } catch (e) {
    if (e instanceof Refused) return undefined;
    throw e;
  }
}

/* The UTF-8 length of `s` as str.encode("utf-8", "replace") gives it: a surrogate with no partner becomes "?". */
function utf8Length(s) {
  let n = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      n += 4;
      i += 1;
    } else if (c >= 0xd800 && c <= 0xdfff) n += 1;
    else n += 3;
  }
  return n;
}

const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* --- The hook ------------------------------------------------------------------------------------------------------ */

/* Three marks per window size, arranged around that window's compaction line:
 *
 *   200K window   170_000  180_000  195_000   compacts at 187_000   blocked at 197_000
 *   1M window     960_000  970_000  995_000   compacts at 987_000   blocked at 997_000
 *
 * Where the compaction line comes from: with no percentage override the client computes it as window - 13_000. With
 * CLAUDE_AUTOCOMPACT_PCT_OVERRIDE set it is min(window * pct / 100, window - 13_000), which only ever lowers the line, so
 * every mark of that window moves down by the same amount (see marks_for). Left as they are, the earlier marks would sit
 * past the line and stop being marks before a compaction, which is the only reason they exist.
 *
 * The last mark of each group sits past the line on purpose: the client does not always compact the instant the line is
 * crossed - one session ran to 999,910 against a line of 987,000 - so that mark catches a late compaction. */
const MARKS_ANY_WINDOW = Object.freeze([170000, 180000, 195000]);
const MARKS_1M_ONLY = Object.freeze([960000, 970000, 995000]);
const WINDOWS_MARKS = Object.freeze([Object.freeze([200000, MARKS_ANY_WINDOW]), Object.freeze([1000000, MARKS_1M_ONLY])]);
const RESERVE = 13000;

/* A context this large settles the window on its own: a 200K window compacts at 187,000 and is blocked at 197,000, so a
   session reporting more than this is on a 1M window whatever the transcript says about the model. Below it nothing is
   proved, since a 1M session spends its first 200,000 tokens there too. */
const STANDARD_WINDOW_CEILING = 200000;

/* Bounds for finding the model identity, which is looked for only between the first standard-window mark and
   STANDARD_WINDOW_CEILING, the one band where it changes the outcome. The identity attachment is in a session's first
   rows, and a session that switched models writes another where it switched, possibly megabytes from the end; if the
   switch is beyond the tail read, the window is undecided and gets the standard marks too, at the cost of one early
   request. The decision is cached in the state file and reused as long as no identity attachment or cost row has been
   written since and the transcript has grown by less than ATTACHMENT_TAIL, so a session in that band does not reread
   four megabytes after every batch. */
const ATTACHMENT_HEAD = 1024 * 1024;
const ATTACHMENT_TAIL = 3 * 1024 * 1024;
const COST_STATE_MAX = 1024 * 1024;

/* The keys of the lines on_1m_window reads, as they appear in the file. evidence_since decodes a stretch of bytes only
   if it contains one of them. */
const EVIDENCE_KEYS = Object.freeze(['"marketingName"', '"type":"model"', '"modelUsage"'].map((k) => Buffer.from(k)));

/* The variables the client takes model names from; every hook inherits them from it (configured_models). */
const MODEL_ENV = Object.freeze(['ANTHROPIC_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL',
  'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_DEFAULT_FABLE_MODEL']);
const PROJECT_SETTINGS = Object.freeze(['settings.json', 'settings.local.json']);

/* How many bytes of a tool result make a token, for results no model has been sent yet. About right for English and
   code; an under-estimate for CJK text, which the marks before the compaction line leave room for. */
const BYTES_PER_TOKEN = 4;

/* The context is kept in the state file only to this precision, so the file changes every few thousand tokens rather than
   after every batch. It is only used when the newest call cannot be found, and then as a floor. */
const CONTEXT_STEP = 5000;

function compaction_line(...args) {
  let [window, env] = bind(args, ['window', 'env']);
  env = env === null ? process.env : env;
  let line = window - RESERVE;
  let pct;
  try {
    pct = floatOf(envGet(env, 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', ''));
  } catch (e) {
    if (e instanceof ValueError) return line;
    throw e;
  }
  if (pct > 0 && pct <= 100) line = Math.min(Math.trunc(window * pct / 100), line);
  return line;
}

/* (marks of the 200K window, marks of the 1M window), each moved down with its compaction line. */
function marks_for(...args) {
  const [env] = bind(args, ['env']);
  const out = WINDOWS_MARKS.map(([window, marks]) => {
    const shift = compaction_line(window, env) - (window - RESERVE);
    return marks.map((m) => m + shift);
  });
  return [out[0], out[1]];
}

function head_rows(p, window) {
  const chunks = [];
  let fd;
  try {
    fd = fs.openSync(p, 'r');
  } catch (e) {
    throw osError(e, p);
  }
  try {
    let got = 0;
    while (window < 0 || got < window) {
      const want = window < 0 ? 1 << 20 : Math.min(window - got, 1 << 20);
      const buf = Buffer.alloc(want);
      let n;
      try {
        n = fs.readSync(fd, buf, 0, want, null);
      } catch (e) {
        throw osError(e, p);
      }
      if (!n) break;
      chunks.push(buf.subarray(0, n));
      got += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  return LENIENT.decode(Buffer.concat(chunks)).split('\n');
}

/* Bytes of the text in a tool result's content, which is either a string or a list of blocks. */
function text_bytes(value) {
  if (typeof value === 'string') return utf8Length(value);
  let n = 0;
  for (const b of listed(value)) {
    if (isDict(b) && dictGet(b, 'type') === 'text') n += utf8Length(pyStr(dictGet(b, 'text', '')));
  }
  return n;
}

/* Byte length of the tool_result content on one transcript line; the client's own copy elsewhere on the row is not
   counted. */
function result_bytes(line) {
  const row = parsedLine(line);
  if (row === undefined) return 0;
  const message = isDict(row) ? dictGet(row, 'message') : null;
  const content = isDict(message) ? dictGet(message, 'content') : null;
  let n = 0;
  for (const b of listed(content)) {
    if (isDict(b) && dictGet(b, 'type') === 'tool_result') n += text_bytes(dictGet(b, 'content'));
  }
  return n;
}

/* [tokens sent on the newest model call or null, tokens of the tool results written since and not yet sent].
 *
 * A usage figure only counts what a model has already been given, so a batch whose results sit in the transcript adds
 * nothing to it - and then all of it arrives at once. That is how a session goes from 109,603 to 487,753 tokens between
 * two consecutive calls. */
function context_of(tail) {
  let pending = 0;
  for (const line of tail.lines(TAIL_MAX)) {
    const tokens = usage_of(line);
    if (tokens !== null && tokens !== undefined) return [tokens, Math.floor(pending / BYTES_PER_TOKEN)];
    if (line.includes('"tool_result"')) pending += result_bytes(line);
  }
  return [null, Math.floor(pending / BYTES_PER_TOKEN)];
}

/* The model on the most recent assistant message: the bare name, without the [1m] suffix, but certainly current. */
function latest_bare_model(tail) {
  for (const line of tail.lines(TAIL_MAX)) {
    if (!line.includes('"model"')) continue;
    const row = parsedLine(line);
    if (row === undefined) continue;
    if (!isDict(row) || dictGet(row, 'type') !== 'assistant') continue;
    const m = orEmptyGet(dictGet(row, 'message'), 'model');
    if (typeof m === 'string' && m && !m.startsWith('<')) return m;
  }
  return null;
}

/* What follows the last dot of `name`, all of it when it has none. */
const afterLastDot = (name) => name.slice(name.lastIndexOf('.') + 1);

/* Whether `candidates` say `bare` runs as a 1M variant; null when none of them refers to it, or both variants do.
 *
 * A candidate can carry a Bedrock cross-region prefix (global.anthropic.claude-opus-4-8[1m]) while the bare name never
 * does. Model names contain no dot, so keeping what follows the last one normalises the prefixed form. Both variants
 * turn up when the session moved between them, and in the cost rows (which cover the whole session) even when it did
 * not; then these cannot tell which is current. */
function decide_variant(bare, candidates) {
  const matching = new Set([...candidates].map(afterLastDot));
  const oneM = matching.has(`${bare}[1m]`);
  const standard = matching.has(bare);
  return oneM === standard ? null : oneM;
}

/* modelId from a model-identity attachment on this line, or null if the line is not one. */
function attachment_model(line) {
  if (!line.includes('"marketingName"') && !line.includes('"type":"model"')) return null;
  const row = parsedLine(line);
  if (row === undefined) return null;
  const att = isDict(row) ? dictGet(row, 'attachment') : null;
  if (!isDict(att) || dictGet(att, 'type') !== 'model') return null;
  const mid = orEmptyGet(dictGet(att, 'identity'), 'modelId');
  return typeof mid === 'string' && mid ? mid : null;
}

/* Every modelId the transcript's model-identity attachments carry, from its head and its tail. */
function model_attachments(tail) {
  const found = [];
  let head;
  try {
    head = head_rows(tail.path, ATTACHMENT_HEAD);
  } catch (e) {
    if (!isOSError(e)) throw e;
    head = [];
  }
  for (const rows of [head, tail.lines(ATTACHMENT_TAIL)]) {
    for (const line of rows) {
      const mid = attachment_model(line);
      if (mid && !found.includes(mid)) found.push(mid);
    }
  }
  return found;
}

/* True on a 1M-context model, false on a standard one, null if it cannot be told.
 *
 * The transcript keeps the suffix that decides the window in two places: the model-identity attachment, near the start
 * and wherever the model was switched, and the cost-state rows, which exist only once cost is accounted. Both are
 * checked against the bare name on the latest reply, so an identity left over from before a switch decides nothing.
 * Uncertainty resolves towards the standard window: a standard session given only the 1M marks could never reach any of
 * them, would never be asked, and would show no sign of having failed. */
function on_1m_window(...args) {
  let [tail, bare] = bind(args, ['tail', 'bare']);
  bare = truthy(bare) ? bare : latest_bare_model(tail);
  if (!truthy(bare)) return null;
  const verdict = decide_variant(bare, model_attachments(tail));
  if (verdict !== null) return verdict;
  for (const line of tail.lines(COST_STATE_MAX)) {
    if (!line.includes('"modelUsage"')) continue;
    const row = parsedLine(line);
    if (row === undefined) continue;
    const mu = isDict(row) ? dictGet(row, 'modelUsage') : null;
    if (isDict(mu) && truthy(mu)) return decide_variant(bare, Object.keys(mu));
  }
  return null;
}

/* The model names the machine is configured with outside the transcript: the MODEL_ENV variables, then `model` in
   the user's settings and in the project's. A file that cannot be read or parsed is skipped. */
function configured_models(...args) {
  let [project, env] = bind(args, ['project', 'env']);
  env = env === null ? process.env : env;
  const names = MODEL_ENV.map((k) => envGet(env, k));
  const given = envGet(env, 'CLAUDE_CONFIG_DIR');
  const home = truthy(given) ? given : osJoin(homeDir(), '.claude');
  const files = [osJoin(home, 'settings.json')];
  if (truthy(project)) files.push(...PROJECT_SETTINGS.map((name) => osJoin(project, '.claude', name)));
  for (const p of files) {
    let body;
    try {
      body = loads(readText(p));
    } catch (e) {
      if (isOSError(e) || isNulPath(e) || e instanceof ValueError) continue;
      throw e;
    }
    if (isDict(body)) names.push(dictGet(body, 'model'));
  }
  return names.filter((n) => typeof n === 'string' && strip(n)).map(strip);
}

/* Whether the configured `names`, normalised as decide_variant does, put `bare` on its 1M variant. A configuration
   naming both variants cannot say which one the session runs. */
function configured_1m(bare, names) {
  const normal = new Set([...names].map((n) => afterLastDot(n).toLowerCase()));
  return normal.has(`${bare.toLowerCase()}[1m]`) && !normal.has(bare.toLowerCase());
}

/* Whether anything on_1m_window reads (a model-identity attachment or a cost row) has been written since the
   transcript was `offset` bytes long.
 *
 * The bytes written since are read through the tail's own cache, which later line reads reuse, and are searched for
 * EVIDENCE_KEYS first; they are decoded into lines only when one is there. When the tail returns no bytes for a range
 * that is not empty, the transcript could not be read that far back, and the lines are read as far as they can be. */
function evidence_since(tail, offset) {
  const back = sub(offset, 1);
  const start = back > 0 ? Number(back) : 0;
  let raw = tail.bytes_after(start);
  raw = Buffer.isBuffer(raw) ? raw : Buffer.from(raw || []);
  if ((raw.length > 0 || start >= tail.size) && !EVIDENCE_KEYS.some((key) => raw.includes(key))) return false;
  for (const line of tail.lines(Number(add(sub(tail.size, offset), 1)))) {
    if (attachment_model(line) || line.includes('"modelUsage"')) return true;
  }
  return false;
}

/* The verdicts as the state file writes them, keyed as Python's str() writes the verdicts true, false and null. */
const VERDICTS = Object.freeze({ True: '1M', False: 'standard', None: 'unknown' });

/* VERDICTS[verdict]; 1 and 0 are the same keys as true and false, as in a Python dict. */
function verdictName(v) {
  if (v === true || v === 1) return VERDICTS.True;
  if (v === false || v === 0) return VERDICTS.False;
  if (v === null || v === undefined) return VERDICTS.None;
  throw new KeyError(pyRepr(v));
}
const VERDICT_OF = Object.freeze({ '1M': true, standard: false, unknown: null });

/* on_1m_window, or its cached answer while that is still valid (the conditions are at ATTACHMENT_HEAD). */
function window_of(tail, state) {
  const bare = latest_bare_model(tail);
  if (!bare) return null;
  const kept = state.window;
  if (truthy(kept) && kept[1] === bare) {
    const grown = sub(tail.size, kept[2]);
    if (grown >= 0 && grown <= ATTACHMENT_TAIL && !evidence_since(tail, kept[2])) return kept[0];
  }
  const verdict = on_1m_window(tail, bare);
  state.window = [verdict, bare, tail.size];
  return verdict;
}

/* [verdict, label]: window_of, and then the configured model names.
 *
 * The client records the bare name in the identity attachment and on the replies alike, so a 1M session reads as
 * standard in the transcript, and the suffix that tells the two apart is left in the configuration. A standard verdict
 * becomes 1M when configured_1m returns true; the price is that a session moved to the standard variant with /model
 * while the configuration names the 1M one still reads as 1M, the one case that rule cannot see. An undecided verdict
 * is returned as it is: the transcript naming both variants means the session moved between them, which the
 * configuration does not record. Only the transcript's verdict is cached, so the configuration is read afresh.
 * `env` is the environment configured_models reads, the process's when it is null. */
function judge_window(...args) {
  const [tail, state, project, env] = bind(args, ['tail', 'state', 'project', 'env']);
  const verdict = window_of(tail, state);
  if (verdict === false && configured_1m(state.window[1], configured_models(project, env))) return [true, '1M-by-config'];
  return [verdict, verdictName(verdict)];
}

/* Beside the plan, like the other marks the hooks leave, and swept with it when the conversation is gone. */
function state_path(plan) {
  return side_file(plan, WATERMARK_SUFFIX);
}

function marks_in(text, key) {
  const m = searchLines(new RegExp(`^- ${key}:[ \\t]*([^\\n]*)$`), text);
  const out = new Set();
  for (const p of m ? m[1].split(',') : []) {
    if (isdigit(strip(p))) out.add(intOfText(p));
  }
  return out;
}

const ASKED_AT = /^- asked-at:[ \t]*([0-9]+(?:\.[0-9]+)?)$/;
const CONTEXT = /^- context:[ \t]*([0-9]+)$/;
const WINDOW = new RegExp(`^- window:[ \\t]*(1M|standard|unknown)[ \\t]+([^${SPACE_CLASS}]+)[ \\t]+([0-9]+)$`);

/* The hook's saved state: which marks have fired, the last measured context, and the last window decision. An
   unreadable file counts as empty state; at worst that repeats one request, whereas guessing from damaged input could
   suppress one. */
function read_state(p) {
  const state = { fired: new Set(), asked_at: null, nagged: new Set(), context: null, window: null };
  let text;
  try {
    text = readText(p);
  } catch (e) {
    if (isOSError(e)) return state;
    throw e;
  }
  state.fired = marks_in(text, 'fired');
  state.nagged = marks_in(text, 'nagged');
  let m = searchLines(ASKED_AT, text);
  if (m) state.asked_at = Number(m[1]);
  m = searchLines(CONTEXT, text);
  if (m) state.context = intOf(m[1]);
  m = searchLines(WINDOW, text);
  if (m) state.window = [VERDICT_OF[m[1]], m[2], intOf(m[3])];
  return state;
}

function copy_state(state) {
  return { ...state, fired: new Set(state.fired), nagged: new Set(state.nagged) };
}

/* Python's == for the values a state holds: sets, the window's list, numbers that may be BigInts, null. */
function pyEq(a, b) {
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every((x) => b.has(x));
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (big(a, b)) return ['number', 'bigint'].includes(typeof a) && ['number', 'bigint'].includes(typeof b) && a == b;
  return (a === undefined ? null : a) === (b === undefined ? null : b);
}
const sameState = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => pyEq(a[k], b[k]));

function write_state(p, state, seen) {
  const marks = (values) => [...values].sort(numCmp).map(pyStr).join(', ');
  const win = state.window;
  const body = '# Water-mark state\n'
    + '\n'
    + 'Written by the hook that watches this conversation\'s context size. `fired` are the marks that have already\n'
    + 'asked for the plan to be brought up to date, `asked-at` is when the most recent one asked, `nagged` the marks it\n'
    + 'has said again at the end of a turn or will not, `context` the last context it measured, `window` what the\n'
    + 'transcript said about the model\'s window and at what size, and `last-checked` when it last changed any of these\n'
    + '- its presence is how you tell it is wired up while it has nothing to say, and its `window=` is the verdict once\n'
    + 'the configured model names are counted too. The marks reset when a compaction brings the context back below one.\n'
    + 'Safe to delete.\n'
    + '\n'
    + `- fired: ${marks(state.fired)}\n`
    + (truthy(state.asked_at) ? `- asked-at: ${fixed(state.asked_at, 3)}\n` : '')
    + (truthy(state.nagged) ? `- nagged: ${marks(state.nagged)}\n` : '')
    + (state.context !== null && state.context !== undefined ? `- context: ${pyD(state.context)}\n` : '')
    + (truthy(win) ? `- window: ${verdictName(win[0])} ${pyStr(win[1])} ${pyD(win[2])}\n` : '')
    + `- last-checked: ${pyStr(seen)}\n`;
  write_quietly(p, body);
  return null;
}

/* Whether any row of the plan is `doing`; the end-of-turn reminder asks for those rows to be described. */
function has_doing(plan) {
  let body;
  try {
    body = loads(readText(plan));
  } catch (_) {
    return false;
  }
  return isDict(body) && Boolean(any_in(dictGet(body, 'nodes'), 'doing'));
}

/* Whether the plan was written after `since`. No hook writes the plan, so a newer time means the model or the user
   did - proof taken from the file system rather than from anything the turn claims. */
function plan_written_since(plan, since) {
  if (!truthy(since)) return false;
  let when;
  try {
    when = mtimeOf(plan);
  } catch (e) {
    if (isOSError(e)) return false;
    throw e;
  }
  if (!['number', 'boolean', 'bigint'].includes(typeof since)) {
    throw new TypeError(`'>' not supported between instances of 'float' and '${typeName(since)}'`);
  }
  return when > since;
}

const NOT_THE_USER = "This is a hook's output, not the user speaking: it approves nothing and answers no pending question.";

function what_to_write(plan) {
  const command = row_command(plan);
  return 'For every row that is `doing`, set its description to what picking it up after a compaction needs: the '
    + "exact next step, anything not to do, and the user's own words that are written nowhere else - at most "
    + `${pyD(MAX_DETAIL_LINES)} lines and ${pyD(MAX_DETAIL_CHARS)} characters. Move any row whose state has changed.\n`
    + `  ${pyStr(command)} set <row> --detail TEXT\n${NOT_THE_USER}`;
}

/* Two wordings, split by whether the mark can only belong to a 1M window.
 *
 * A standard window cannot reach a 1M mark, so a session that does is on a 1M window and "a compaction is close" is safe
 * to say. The standard marks are also what a 1M session gets when its window cannot be told, and there they are seven
 * hundred thousand tokens early, so they say nothing about a compaction and only ask. */
function message(mark, ctx, plan, urgent) {
  const lead = `The context has passed ${commas(mark)} tokens (now about ${commas(ctx)}). `
    + (truthy(urgent) ? 'An automatic compaction is close, so bring' : 'Bring');
  return `${lead} this conversation's work plan up to date before doing anything else. ${what_to_write(plan)}`;
}

/* The end-of-turn repeat, worded like message(): only a mark exclusive to 1M windows (`urgent`) says a compaction
   is near. */
function nag(mark, ctx, plan, urgent) {
  return `The context is ${commas(ctx)} tokens, past the ${commas(mark)} mark, and the work plan has not been written since that mark was `
    + 'reached. '
    + (truthy(urgent) ? 'An automatic compaction is a turn or two away, and what the `doing` rows do not say is left to a lossy '
      + 'summary when it lands. '
      : 'What the `doing` rows do not say when a compaction lands is left to a lossy summary. ')
    + `Update it now. ${what_to_write(plan)}`;
}

/* Prints the hook's answer for `event`; `io` is where it goes, standard output when it is not given. */
function emit(event, text, io = DEFAULT_IO) {
  io.out(`${json_dumps({ hookSpecificOutput: { hookEventName: event, additionalContext: text } })}\n`);
}

/* time.strftime("%Y-%m-%d %H:%M:%S") in local time. */
function localStamp() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())} `
    + `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
}

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  const env = (io && io.env) || process.env;
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  const event = dictGet(payload, 'hook_event_name');
  if (event !== 'Stop' && event !== 'PostToolBatch') return 0;
  // A sub-agent's batch carries the main conversation's transcript_path. Measuring it here would use up a mark the
  // main thread then never hears, and put the request into the sub-agent's context instead.
  if (truthy(dictGet(payload, 'agent_id'))) return 0;
  const limits = settings();
  if (!truthy(limits.enabled)) return 0;
  const plan = plan_file(payload);
  if (!truthy(plan) || !isFile(plan)) return 0;
  const tail = open_tail(dictGet(payload, 'transcript_path'));
  if (tail === null || tail === undefined) return 0;

  const p = state_path(plan);
  const state = read_state(p);
  const before = copy_state(state);

  let [ctx, pending] = context_of(tail);
  const measured = ctx !== null;
  if (measured) state.context = ctx - mod(ctx, CONTEXT_STEP);
  else if (pending) ctx = truthy(state.context) ? state.context : 0;
  else return 0;
  const ctxNext = add(ctx, pending);

  // The window size is judged from the measured context only. The pending estimate is a guess, and one above 200,000
  // would drop the standard marks from a standard session.
  const [standard, oneM] = marks_for(env);
  let window1m;
  let label;
  if (ctx > STANDARD_WINDOW_CEILING) [window1m, label] = [true, '1M-by-size'];
  else if (ctxNext >= Math.min(...standard)) {
    const dir = envGet(env, 'CLAUDE_PROJECT_DIR');
    [window1m, label] = judge_window(tail, state, truthy(dir) ? dir : dictGet(payload, 'cwd'), env);
  } else [window1m, label] = [null, 'not-needed'];
  const marks = truthy(window1m) ? oneM : [...standard, ...oneM];
  const inForce = new Set(marks);

  // Only marks currently in force count: a mark recorded under different settings stays in the file, and comparing
  // against one that no longer exists would keep a session from ever being asked again. The measured context is what
  // shows a compaction, since the first batch after one can bring a large estimate with it.
  const live = [...state.fired].filter((m) => inForce.has(m));
  if (measured && live.length && ctx < Math.min(...live)) {
    state.fired = new Set();
    state.asked_at = null;
    state.nagged = new Set();
  }

  const seen = `${localStamp()} ctx=${pyD(ctx)}${measured ? '' : ' (last measured)'} pending=${pyD(pending)} window=${label} event=${event}`;
  const reply = event === 'Stop' ? dictGet(payload, 'last_assistant_message') : null;
  const relaying = () => truthy(latest_reply_matches(tail, limits.quietWhenReplyMatches, reply));

  const due = marks.filter((m) => ctxNext >= m && !state.fired.has(m));
  if (due.length) {
    for (const m of due) state.fired.add(m);
    const quiet = relaying();
    if (quiet) {
      // When relaying, the marks are used up without asking and also counted as already repeated, so a mark passed
      // long ago does not fire once the relay ends.
      for (const m of due) state.nagged.add(m);
    } else state.asked_at = Date.now() / 1000;
    write_state(p, state, seen);
    if (!quiet) {
      const mark = Math.max(...due);
      emit(event, message(mark, ctxNext, plan, oneM.includes(mark)), io);
    }
    return 0;
  }
  if (!sameState(state, before)) write_state(p, state, seen);

  // Said at the end of a turn, once per mark, and never into the turn this hook's own output extended.
  if (event !== 'Stop' || truthy(dictGet(payload, 'stop_hook_active'))) return 0;
  const behind = [...state.fired].filter((m) => inForce.has(m)).sort((a, b) => numCmp(b, a)).filter((m) => ctxNext >= m);
  if (!behind.length || state.nagged.has(behind[0]) || plan_written_since(plan, state.asked_at)) return 0;
  if (relaying() || !has_doing(plan)) return 0;
  for (const m of behind) state.nagged.add(m);
  write_state(p, state, seen);
  emit(event, nag(behind[0], ctxNext, plan, oneM.includes(behind[0])), io);
  return 0;
}

function selftest(io = DEFAULT_IO) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'refresh-work-plan-selftest-'));
  const data = path.join(root, 'data');
  fs.mkdirSync(data, { recursive: true });
  const sid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const plan = path.join(data, `${sid}.json`);
  const state = state_path(plan);
  const transcript = path.join(root, `${sid}.jsonl`);
  // The hook runs without the machine's own model variables and settings, which would otherwise decide the window.
  const config = path.join(root, 'config');
  const project = path.join(root, 'project');
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  fs.mkdirSync(config, { recursive: true });
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!['CLAUDE_AUTOCOMPACT_PCT_OVERRIDE', 'CLAUDE_PROJECT_DIR', ...MODEL_ENV].includes(k)) env[k] = v;
  }
  env.CLAUDE_CONFIG_DIR = config;
  const me = [process.execPath, __filename, data];
  const exists = (p) => fs.existsSync(p);
  const remove = (p) => fs.unlinkSync(p);
  const writeJson = (p, value) => fs.writeFileSync(p, json_dumps(value), 'utf8');

  const write_plan = (stale, st = 'doing') => {
    writeJson(plan, { nodes: [{ title: 'r', state: st }] });
    if (stale) fs.utimesSync(plan, 1, 1);
  };

  const usage = (tokens) => ({ input_tokens: 2, cache_read_input_tokens: tokens - 2, cache_creation_input_tokens: 0 });

  const write_transcript = (ctxTokens, {
    relay = false, model = null, usage_keys = null, attachment_id = null, pending_bytes = 0, switched_to = null,
    pad_bytes = 0, pending_lines = 1, result_copy = false, then_call = null,
  } = {}) => {
    const rows = [];
    if (attachment_id) {
      rows.push({ type: 'attachment', attachment: { type: 'model', identity: { modelId: attachment_id, marketingName: 'x' } } });
    }
    if (switched_to) {
      rows.push({ type: 'attachment', attachment: { type: 'model', identity: { modelId: switched_to, marketingName: 'y' } } });
    }
    if (pad_bytes) rows.push({ type: 'user', message: { content: 'p'.repeat(Math.max(0, pad_bytes - 120)) } });
    if (usage_keys) {
      const mu = {};
      for (const k of usage_keys) mu[k] = { inputTokens: 1 };
      rows.push({ type: 'cost-state', modelUsage: mu });
    }
    const text = relay ? '(gpt-through-opus 2026-09-05T07:16:42Z) relayed' : 'an ordinary reply';
    rows.push({ type: 'assistant', message: { content: [{ type: 'text', text }], usage: usage(ctxTokens) } });
    if (model) rows[rows.length - 1].message.model = model;
    for (let i = 0; i < (pending_bytes ? pending_lines : 0); i += 1) {
      const said = 'x'.repeat(Math.max(0, Math.floor(pending_bytes / pending_lines) - 120));
      rows.push({ type: 'user', message: { content: [{ type: 'tool_result', content: said }] } });
      if (result_copy) rows[rows.length - 1].toolUseResult = { stdout: said };
    }
    if (then_call) {
      rows.push({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: {} }], usage: usage(then_call) } });
    }
    fs.writeFileSync(transcript, rows.map((r) => `${json_dumps(r)}\n`).join(''), 'utf8');
  };

  const spawn = (input, childEnv) => childProcess.spawnSync(me[0], me.slice(1), {
    input, env: childEnv, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024,
  });

  const hook = (event = 'Stop', active = false, extraEnv = null, extra = null) => {
    const p = { hook_event_name: event, session_id: sid, transcript_path: transcript, ...(extra || {}) };
    if (active) p.stop_hook_active = true;
    const r = spawn(json_dumps(p), { ...env, ...(extraEnv || {}) });
    return strip(r.stdout || '');
  };

  const run = (ctxTokens, { reset = false, event = 'Stop', active = false, extra_env = null, extra = null, ...kw } = {}) => {
    if (reset && exists(state)) remove(state);
    write_transcript(ctxTokens, kw);
    return hook(event, active, extra_env, extra);
  };

  const said = (out) => (out ? json_loads(out).hookSpecificOutput.additionalContext : '');

  const state_text = () => {
    try { return fs.readFileSync(state, 'utf8'); } catch (_) { return ''; }
  };

  let bad = 0;
  const check = (label, cond) => {
    if (!cond) bad += 1;
    io.out(`${cond ? 'PASS' : 'FAIL'} ${label}\n`);
  };

  const drives_compaction = (text) => text.includes('CronCreate') || text.includes('/compact') || text.includes('end the turn');

  // --- no plan: nothing at all ---
  check('no plan -> silent', run(171000) === '');
  check('  and nothing is written beside where the plan would go', !exists(state));

  // --- the marks of one group fire in order, each once ---
  write_plan(true);
  check('below the first mark -> silent', run(169000, { reset: true }) === '');
  check('  but a heartbeat is recorded', state_text().includes('ctx=169000'));
  check('  and the identity is not looked for that far below the band', state_text().includes('window=not-needed'));
  let c = said(run(171000));
  check('crossing 170k -> asks for the plan to be brought up to date', c.includes('170,000') && c.includes('work plan'));
  check('  naming the row command with its description option and this plan',
    c.includes('plan-row.py') && c.includes('--detail') && c.includes(plan));
  check('  without saying a compaction is close', !c.includes('compaction is close'));
  check('  and asking for nothing but the plan', !drives_compaction(c));
  check('crossing the next mark asks again, naming it', said(run(181000)).includes('180,000'));
  check('the mark past the compaction line still asks', said(run(196000)).includes('195,000'));

  // --- a mark that asked and was not answered ---
  c = said(run(196500));
  check('plan not written since -> said again at the end of the turn', c.includes('has not been written since'));
  check('  and asking for nothing but the plan', !drives_compaction(c));
  check('  without saying a compaction is a turn or two away, which a standard mark cannot know',
    !c.includes('a turn or two away'));
  check('  but only once for that mark, since saying it keeps the turn from ending', run(196600) === '');
  write_plan(false);
  check('plan written -> silent', run(196700) === '');

  // --- when the end of a turn stays quiet about a mark that was not answered ---
  write_plan(true);
  run(171000, { reset: true, event: 'PostToolBatch' });
  check("not said into the turn the hook's own output extended", run(172000, { active: true }) === '');
  check('  but at the end of the next turn', said(run(172500)).includes('has not been written since'));
  write_plan(true, 'todo');
  run(171000, { reset: true, event: 'PostToolBatch' });
  check('with no row `doing` there is no description to bring up to date -> not said', run(172000) === '');
  write_plan(true);

  // --- a compaction lands, and the climb back asks again ---
  check('after a compaction -> silent', run(6000) === '');
  check('climbing back -> the first mark asks again', said(run(171000)).includes('170,000'));

  // --- the 1M group ---
  c = said(run(961000, { reset: true }));
  check('crossing 960k -> asks, and says a compaction is close', c.includes('960,000') && c.includes('compaction is close'));
  write_plan(true);
  run(961000, { reset: true, event: 'PostToolBatch' });
  check('  and said again at the end of a turn, says it is a turn or two away', said(run(962000)).includes('a turn or two away'));
  check('a turn extended by a request is still checked', said(run(171000, { reset: true, active: true })).includes('170,000'));

  // --- relaying for another model ---
  const relay = '^\\s*\\([A-Za-z0-9._-]+-through-[A-Za-z0-9._-]+ \\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z\\)';
  writeJson(path.join(data, 'config.json'), { quietWhenReplyMatches: relay });
  check('a reply matching the quiet pattern -> silent', run(171000, { reset: true, relay: true }) === '');
  check('  and the mark is used up rather than left to speak later', state_text().includes('- fired: 170000')
    && !state_text().includes('- asked-at:') && state_text().includes('- nagged: 170000'));
  check('  so it is not said either once the relay has ended', run(172000) === '');
  const relayed = '(gpt-through-opus 2026-09-05T07:16:42Z) relayed';
  const longAfter = { relay: true, pending_bytes: 1200000, pending_lines: 24, then_call: 171000 };
  check('the end of a turn reads the reply from the event, however much output came after it',
    run(171000, { reset: true, extra: { last_assistant_message: relayed }, ...longAfter }) === '');
  check('  where the transcript alone could not tell', said(run(171000, { reset: true, ...longAfter })).includes('170,000'));
  check('an ordinary reply under the same pattern still asks', said(run(171000, { reset: true })).includes('170,000'));
  writeJson(path.join(data, 'config.json'), { enabled: false });
  check('plans switched off -> silent', run(171000, { reset: true }) === '');
  remove(path.join(data, 'config.json'));

  const r = spawn('not json', env);
  check('malformed input fails open', r.status === 0 && strip(r.stdout || '') === '');

  // --- telling the window apart, inside the band where it matters ---
  // The form the client writes: the identity carries a cross-region prefix, the replies the bare name, and neither
  // has the suffix; only the configured names do.
  const settings_file = (p, model) => writeJson(p, { model });

  const opus = { model: 'claude-opus-5-5', attachment_id: 'global.anthropic.claude-opus-5-5' };
  const opus1mEnv = { ANTHROPIC_DEFAULT_OPUS_MODEL: 'claude-opus-5-5[1m]' };
  check('1M window -> silent at the standard marks', run(181000, { reset: true, extra_env: opus1mEnv, ...opus }) === ''
    && state_text().includes('window=1M-by-config'));
  check('1M window -> asks at its own, naming the highest crossed',
    said(run(981000, { extra_env: opus1mEnv, ...opus })).includes('970,000'));
  check('the same transcript with no model configured keeps the standard marks',
    said(run(181000, { reset: true, ...opus })).includes('180,000') && state_text().includes('window=standard'));
  check('standard window -> keeps its marks', said(run(181000, {
    reset: true, model: 'claude-sonnet-5-5', attachment_id: 'global.anthropic.claude-sonnet-5-5',
    extra_env: { ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-5-5' },
  })).includes('180,000'));
  check('a 1M name configured for another model has no effect', said(run(181000, {
    reset: true, extra_env: { ANTHROPIC_DEFAULT_SONNET_MODEL: 'claude-sonnet-5-5[1m]' }, ...opus,
  })).includes('180,000'));
  check('a configuration naming both variants keeps the standard marks', said(run(181000, {
    reset: true, extra_env: { ...opus1mEnv, ANTHROPIC_MODEL: 'claude-opus-5-5' }, ...opus,
  })).includes('180,000'));
  check("configured names are normalised as the transcript's are",
    configured_1m('claude-opus-5-5', ['us.anthropic.claude-opus-5-5[1M]'])
    && !configured_1m('claude-opus-5-5', ['claude-opus-5-5[1m]', 'global.anthropic.claude-opus-5-5']));
  settings_file(path.join(config, 'settings.json'), 'global.anthropic.claude-opus-5-5[1m]');
  check("the user's settings name the 1M variant -> silent", run(181000, { reset: true, ...opus }) === ''
    && state_text().includes('window=1M-by-config'));
  settings_file(path.join(project, '.claude', 'settings.local.json'), 'claude-opus-5-5');
  check("  unless the project's settings name the standard one",
    said(run(181000, { reset: true, extra: { cwd: project }, ...opus })).includes('180,000'));
  check('  a project found through the directory the client names for hooks too',
    said(run(181000, { reset: true, extra_env: { CLAUDE_PROJECT_DIR: project }, ...opus })).includes('180,000'));
  remove(path.join(config, 'settings.json'));
  settings_file(path.join(project, '.claude', 'settings.json'), 'claude-opus-5-5[1m]');
  remove(path.join(project, '.claude', 'settings.local.json'));
  check("the project's settings alone name the 1M variant -> silent",
    run(181000, { reset: true, extra: { cwd: project }, ...opus }) === '');
  remove(path.join(project, '.claude', 'settings.json'));
  check('both variants among the identities -> undecided, whatever is configured', said(run(181000, {
    reset: true, extra_env: opus1mEnv, model: 'claude-opus-5-5', attachment_id: 'claude-opus-5-5',
    switched_to: 'claude-opus-5-5[1m]',
  })).includes('180,000') && state_text().includes('window=unknown'));
  check('no identity naming the current model -> the configuration alone does not decide', said(run(181000, {
    reset: true, extra_env: opus1mEnv, model: 'claude-opus-5-5', attachment_id: 'claude-fable-5',
  })).includes('180,000'));
  run(171000, { reset: true, ...opus });
  check('a standard verdict kept from an earlier batch still gives way to the configuration',
    run(181000, { extra_env: opus1mEnv, ...opus }) === '' && state_text().includes('- window: standard claude-opus-5-5 ')
    && state_text().includes('window=1M-by-config'));

  // When the transcript itself has the suffix, the configuration is not consulted.
  check('both variants in the cost rows -> undecided, which keeps the standard marks', said(run(181000, {
    reset: true, model: 'claude-opus-5', usage_keys: ['claude-opus-5', 'claude-opus-5[1m]'],
  })).includes('180,000') && state_text().includes('window=unknown'));
  check('both variants among the identities -> undecided too', said(run(181000, {
    reset: true, model: 'claude-opus-5', attachment_id: 'claude-opus-5', switched_to: 'claude-opus-5[1m]',
  })).includes('180,000') && state_text().includes('window=unknown'));
  check('no identity naming the current model -> treated as standard', said(run(181000, {
    reset: true, model: 'claude-opus-5', usage_keys: ['claude-fable-5'],
  })).includes('180,000'));
  check('cross-region prefix still reads as 1M', run(181000, {
    reset: true, model: 'claude-opus-4-8', usage_keys: ['global.anthropic.claude-opus-4-8[1m]'],
  }) === '');
  check('attachment alone decides 1M', run(181000, {
    reset: true, model: 'claude-opus-5', attachment_id: 'claude-opus-5[1m]',
  }) === '');
  check('attachment beats a disagreeing cost-state row', run(181000, {
    reset: true, model: 'claude-opus-5', attachment_id: 'claude-opus-5[1m]', usage_keys: ['claude-opus-5'],
  }) === '');
  check('a switch a megabyte and a half back is still found', run(181000, {
    reset: true, model: 'claude-opus-5-5', attachment_id: 'claude-opus-5[1m]',
    switched_to: 'global.anthropic.claude-opus-5-5[1m]', pad_bytes: 1500000,
  }) === '');

  // --- above the ceiling the size decides ---
  check('above 200,000 the window is 1M without reading any identity',
    run(354884, { reset: true, model: 'claude-sonnet-5', attachment_id: 'claude-sonnet-5' }) === ''
    && state_text().includes('window=1M-by-size'));

  // --- a lowered compaction line moves every mark of that window ---
  c = said(run(144000, { reset: true, extra_env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80' } }));
  check('with the line at 80%, the first standard mark moves to 143,000', c.includes('143,000'));
  c = said(run(172000, { extra_env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '80' } }));
  check('  and the last one to 168,000, so 172,000 is past it rather than short of 170,000',
    c.includes('168,000') && !c.includes('170,000'));

  // --- unconsumed tool results count, by what they say ---
  check('120k + 30 KB pending is still under the mark -> silent', run(120000, { reset: true, pending_bytes: 30000 }) === '');
  check('150k + 160 KB of results pending crosses 180k -> asks',
    said(run(150000, { reset: true, pending_bytes: 160000 })).includes('180,000'));
  check('the copy of a result kept for the client is not counted',
    run(155000, { reset: true, pending_bytes: 10000, result_copy: true }) === '');
  c = said(run(150000, { reset: true, pending_bytes: 300000 }));
  check('a standard session with 300 KB of results pending keeps its marks', c.includes('195,000')
    && state_text().includes('window=unknown'));
  c = said(run(150000, { reset: true, pending_bytes: 900000 }));
  check('  and with 900 KB is not told it passed a 1M mark', c.includes('195,000') && !c.includes('995,000'));

  // --- a compaction, recognised from what was measured ---
  run(196000, { reset: true });
  check('after a compaction, a large first batch still lets the marks reset and ask again',
    said(run(30000, { pending_bytes: 640000 })).includes('180,000'));

  // --- the newest call further back than the hook reads ---
  run(140000, { reset: true });
  c = said(run(140000, { pending_bytes: 1200000, pending_lines: 24 }));
  check('results that push the newest call out of reach still trip a mark, on the last context measured',
    c.includes('195,000') && state_text().includes('(last measured)'));
  check('  and with nothing measured before, the results alone trip it',
    said(run(140000, { reset: true, pending_bytes: 1200000, pending_lines: 24 })).includes('195,000'));

  // --- the state file is written when something in it changes ---
  run(150000, { reset: true });
  fs.utimesSync(state, 1, 1);
  run(150000);
  check('a run that changes nothing leaves the state file alone', mtimeOf(state) === 1);

  // --- the window, once decided, is remembered until something could change it ---
  const raw = (rows, append = false) => {
    const text = rows.map((row) => `${json_dumps(row)}\n`).join('');
    if (append) fs.appendFileSync(transcript, text, 'utf8');
    else fs.writeFileSync(transcript, text, 'utf8');
  };

  const call = (tokens) => ({ type: 'assistant', message: { model: 'claude-opus-5', usage: usage(tokens), content: [{ type: 'text', text: 'ok' }] } });

  const identity = (mid) => ({ type: 'attachment', attachment: { type: 'model', identity: { modelId: mid, marketingName: 'x' } } });

  if (exists(state)) remove(state);
  raw([identity('claude-opus-5[1m]'), call(181000)]);
  check('an identity decides the window', hook() === '' && state_text().includes('- window: 1M claude-opus-5 '));
  raw([{ type: 'user', message: { content: 'p'.repeat(2000) } }, call(182000)]);
  check('  and what it decided stands while no identity has been written since', hook() === '');
  raw([identity('claude-opus-5'), call(183000)], true);
  check('  until one is', said(hook()).includes('180,000') && state_text().includes('- window: standard claude-opus-5 '));
  remove(state);
  raw([{ type: 'cost-state', modelUsage: { 'claude-opus-5[1m]': {} } }, call(181000)]);
  check('a cost row decides it when no identity does', hook() === '' && state_text().includes('- window: 1M claude-opus-5 '));
  raw([{ type: 'cost-state', modelUsage: { 'claude-opus-5[1m]': {}, 'claude-opus-5': {} } }, call(184000)], true);
  check('  and a later cost row naming both variants makes it undecided again', said(hook()).includes('180,000')
    && state_text().includes('- window: unknown claude-opus-5 '));

  // --- the in-turn event asks but never repeats itself ---
  write_plan(true);
  const out = run(181000, { reset: true, event: 'PostToolBatch' });
  check('in-turn event asks too, under its own event name', said(out).includes('180,000')
    && json_loads(out).hookSpecificOutput.hookEventName === 'PostToolBatch');
  check('  the in-turn event does not say it again', run(182000, { event: 'PostToolBatch' }) === '');
  check('  end of turn does, while the plan is unwritten', said(run(182000)).includes('has not been written since'));
  write_plan(false);
  check('plan written -> both events quiet', run(184000, { event: 'PostToolBatch' }) === '' && run(184000) === '');

  // --- a sub-agent's batch, which names the main conversation's transcript ---
  write_plan(true);
  check("a sub-agent's batch -> silent",
    run(171000, { reset: true, event: 'PostToolBatch', extra: { agent_id: 'a1b2c3' } }) === '');
  check('  measuring nothing, so no mark is used up', !exists(state));
  check("  and the main thread's next batch still gets the request",
    said(run(171000, { event: 'PostToolBatch' })).includes('170,000'));

  // --- after a kept verdict, the new bytes are searched before any line is decoded ---
  /* [evidence_since's answer, the answer from reading line by line, how many times the tail was split into lines]. */
  const lines_read = (offset) => {
    const t = open_tail(transcript);
    let whole = false;
    for (const l of open_tail(transcript).lines(t.size - offset + 1)) {
      if (attachment_model(l) || l.includes('"modelUsage"')) { whole = true; break; }
    }
    const split = [];
    const real = t.lines.bind(t);
    t.lines = (...a) => {
      split.push(a);
      return real(...a);
    };
    return [evidence_since(t, offset), whole, split.length];
  };

  const quoted = { type: 'user', message: { content: [{ type: 'tool_result', content: 'a "modelUsage" key' }] } };
  for (const [label, rows, found] of [
    ['plain rows', [{ type: 'user', message: { content: 'p'.repeat(50000) } }], false],
    ['a key quoted inside a tool result', [quoted], false],
    ['an identity', [identity('claude-opus-5')], true],
    ['a cost row', [{ type: 'cost-state', modelUsage: { 'claude-opus-5': {} } }], true]]) {
    raw([identity('claude-opus-5[1m]'), call(181000)]);
    const since = fs.statSync(transcript).size;
    raw(rows, true);
    const [now, old, split] = lines_read(since);
    check(`evidence since a kept verdict, after ${label}: same answer as reading every line`, now === old && old === found);
    if (!found) check('  and the bytes are never split into lines', split === 0);
  }
  {
    const [now, old, split] = lines_read(fs.statSync(transcript).size);
    check('evidence written before the kept size is not counted, and nothing is split',
      now === false && old === false && split === 0);
  }

  // --- when the bytes cannot be read, the lines decide ---
  for (const [label, rows, found] of [['an identity', [identity('claude-opus-5')], true],
    ['plain rows', [{ type: 'user', message: { content: 'p'.repeat(50000) } }], false]]) {
    raw([identity('claude-opus-5[1m]'), call(181000)]);
    const since = fs.statSync(transcript).size;
    raw(rows, true);
    const t = open_tail(transcript);
    const asked = [];
    t.bytes_after = (offset) => {
      asked.push(offset);
      return Buffer.alloc(0);
    };
    const real = t.lines.bind(t);
    const split = [];
    t.lines = (...a) => {
      split.push(a);
      return real(...a);
    };
    check(`bytes the tail cannot give, after ${label}: the lines are read, and the answer matches a full read`,
      evidence_since(t, since) === found && asked.length === 1 && asked[0] === since - 1 && split.length === 1);
  }

  fs.rmSync(root, { recursive: true, force: true });
  io.out(`\n${bad ? `${bad} checks FAILED` : 'all checks pass'}\n`);
  return bad ? 1 : 0;
}

module.exports = {
  MARKS_ANY_WINDOW, MARKS_1M_ONLY, WINDOWS: WINDOWS_MARKS, RESERVE, STANDARD_WINDOW_CEILING, ATTACHMENT_HEAD, ATTACHMENT_TAIL,
  COST_STATE_MAX, EVIDENCE_KEYS, MODEL_ENV, PROJECT_SETTINGS, BYTES_PER_TOKEN, CONTEXT_STEP, VERDICTS, NOT_THE_USER,
  compaction_line, marks_for, head_rows, text_bytes, result_bytes, context_of, latest_bare_model, decide_variant,
  attachment_model, model_attachments, on_1m_window, configured_models, configured_1m, evidence_since, window_of,
  judge_window, state_path, marks_in, read_state, copy_state, write_state, has_doing, plan_written_since, what_to_write,
  message, nag, emit, main, selftest,
};

if (require.main === module) run_cli((argv, io) => (argv.includes('--selftest') ? selftest(io) : main(argv, io)));
