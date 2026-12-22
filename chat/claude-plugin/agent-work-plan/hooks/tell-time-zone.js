// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/tell-time-zone.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Tell the model which time zone the user reads the panel in, when that is not this machine's.
 *
 * With Remote SSH the model runs on one machine and the person reads on another, often hours apart. Every clock the
 * model can see is this machine's - `date`, file times, logs, the date the agent gives as today - while the panel shows
 * times in the reader's zone, so a model that reports "finished at 04:30" is right by a clock the reader never sees.
 *
 * Where the agent itself has already told the model the same zone since the last compaction, nothing is said
 * (plan_agent.agent_told): Codex's pages do, Claude Code does not.
 *
 * It is said when the conversation has not been told yet, and again only when something has made the last telling stale
 * or far away (see `due`): after a compaction, which summarises it away; when the offset changes, at a daylight-saving
 * change or a different client; when either side's date turns over, since "today" then means two different days; and
 * once the context has grown well past where it was last said. The sentence is about 90 tokens, and saying it on every
 * message cost that much again each time for a fact that had not changed. Nothing at all is said while the two zones
 * agree, which keeps a window on its own machine at no cost.
 *
 * The zone comes from the panel, by way of the extension (src/panel-tz.js reports it, extension.js leaves it in this
 * machine's file under ZONE_DIR, or in ZONE_FILE when it names no machine). The hook has no zone database of its own:
 * it reads the time there from the system's zone files the way the C library does when TZ names that zone (the TZif
 * data, and the POSIX TZ string at its end for times past the last transition, by glibc's rules), so the abbreviation
 * and offset are the ones `date` gives there. Intl would not do: its zone data is its own, and it names some zones by
 * their offset (Asia/Kolkata as GMT+5:30) where the zone file says IST.
 */
const fs = require('fs');
const os = require('os');
const nodePath = require('path');

const { PyFloat, json_dumps, match, run_cli } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['AGENT', 'TOLD_BY', 'TOLD_SUFFIX', 'agent_told', 'current_context', 'data_dir', 'fixture_agent_told',
  'fixture_compacted', 'fixture_usage', 'latest_reply_matches', 'open_tail', 'plan_file', 'read_payload', 'settings',
  'side_file', 'write_quietly'];
/* A name the module does not have fails the require, as a missing name fails a Python import. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  AGENT, TOLD_BY, TOLD_SUFFIX, agent_told, current_context, data_dir, fixture_agent_told, fixture_compacted, fixture_usage,
  latest_reply_matches, open_tail, plan_file, read_payload, settings, side_file, write_quietly,
} = planPath;

/* --- The few Python semantics the code below relies on ---------------------------------------------------------- */

const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

class AttributeError extends Error {
  constructor(message) { super(message); this.name = 'AttributeError'; }
}
class KeyError extends Error {
  constructor(message) { super(message); this.name = 'KeyError'; }
}
class ValueError extends Error {
  constructor(message) { super(message); this.name = 'ValueError'; }
}
class OverflowError extends Error {
  constructor(message) { super(message); this.name = 'OverflowError'; }
}

/* Whether `v` is a dict: a Map (as loads() gives one) or an object of no class; pycompat's is_dict takes no Map. */
function isDict(v) {
  if (v instanceof Map) return true;
  if (v === null || typeof v !== 'object' || Array.isArray(v) || v instanceof PyFloat) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
const hasKey = (d, k) => (d instanceof Map ? d.has(k) : Object.prototype.hasOwnProperty.call(d, k));
/* d.get(k, fallback). */
const dictGet = (d, k, fallback = null) => (hasKey(d, k) ? (d instanceof Map ? d.get(k) : d[k]) : fallback);
/* The entries of dict `d` in order. */
const entriesOf = (d) => (d instanceof Map ? [...d.entries()] : Object.keys(d).map((k) => [k, d[k]]));

/* Python's name for the type of `v`, as its messages give it. Unlike pycompat's type_name, a bigint is an
   int (loads() gives an int too large for a number as one) and an object other than a dict or a list is named by its
   typeof (a Set, an Error). */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'bigint') return 'int';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (v instanceof PyFloat) return 'float';
  if (Array.isArray(v)) return 'list';
  if (isDict(v)) return 'dict';
  return typeof v;
}

/* bool(v) as Python gives it. Unlike pycompat's truthy, a Map (as loads() gives a dict) counts by its size. */
function truthy(v) {
  if (v === null || v === undefined || v === false || v === '' || v === 0 || v === 0n) return false;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (v instanceof Map) return v.size > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return true;
}

/* Whether `v` is a Python int: a whole number (a bool is one). */
const isInt = (v) => typeof v === 'boolean' || typeof v === 'bigint' || (typeof v === 'number' && Number.isInteger(v));
/* Whether `v` is a Python number. */
const isNumber = (v) => isInt(v) || typeof v === 'number' || v instanceof PyFloat;
/* The value of number `v` as a JavaScript number. */
const numberOf = (v) => (v instanceof PyFloat ? v.value : Number(v));
/* a - b for two numbers: exact when both are ints, as Python's are. */
const difference = (a, b) => (isInt(a) && isInt(b) ? BigInt(a) - BigInt(b) : numberOf(a) - numberOf(b));
/* a >= b for two numbers, exact when both are ints. */
const atLeast = (a, b) => (isInt(a) && isInt(b) ? BigInt(a) >= BigInt(b) : numberOf(a) >= numberOf(b));

/* a == b for values read from JSON, as Python compares them: numbers by value whatever their type (True == 1), lists
   item by item, dicts by their keys and values. */
function pyEq(a, b) {
  if (isNumber(a) && isNumber(b)) return isInt(a) && isInt(b) ? BigInt(a) === BigInt(b) : numberOf(a) === numberOf(b);
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  if (a === null || a === undefined || b === null || b === undefined) return (a === null || a === undefined) && (b === null || b === undefined);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (isDict(a) && isDict(b)) {
    const ea = entriesOf(a);
    if (ea.length !== entriesOf(b).length) return false;
    return ea.every(([k, x]) => hasKey(b, k) && pyEq(x, dictGet(b, k)));
  }
  return false;
}

/* d[k] for a dict: KeyError when it has no such key, TypeError when `d` is not one. */
function item(d, k) {
  if (isDict(d)) {
    if (!hasKey(d, k)) throw new KeyError(`'${k}'`);
    return dictGet(d, k);
  }
  if (Array.isArray(d)) throw new TypeError('list indices must be integers or slices, not str');
  if (typeof d === 'string') throw new TypeError('string indices must be integers');
  throw new TypeError(`'${typeName(d)}' object is not subscriptable`);
}

/* a - b for numbers, with the TypeError Python raised for anything else. */
function minus(a, b) {
  if (!isNumber(a) || !isNumber(b)) {
    throw new TypeError(`unsupported operand type(s) for -: '${typeName(a)}' and '${typeName(b)}'`);
  }
  return difference(a, b);
}

/* Whether `t` has attribute `name`: only a struct_time (localtime() below) has the tm_* ones; a dict's keys are not
   attributes. */
const hasAttr = (t, name) => Array.isArray(t) && Object.prototype.hasOwnProperty.call(t, name);
/* An attribute of a struct_time; AttributeError as Python's for anything that has none. */
function attr(t, name) {
  if (hasAttr(t, name)) return t[name];
  throw new AttributeError(`'${typeName(t)}' object has no attribute '${name}'`);
}
/* getattr(t, name, fallback). */
const attrOr = (t, name, fallback) => (hasAttr(t, name) ? t[name] : fallback);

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

/* os.path.join(a, *parts). */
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

/* os.path.isfile(p). */
function isfile(p) {
  try { return fs.statSync(p).isFile(); } catch (_) { return false; }
}

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound as Python binds them: in order, then by name from a last options object. */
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

/* What json.loads raises for text that is not JSON (a ValueError). */
class JSONDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'JSONDecodeError'; }
}

/**
 * The value of JSON `text` as json.loads gives it, kept so that a file written back from it has the bytes Python wrote:
 * NaN, Infinity and -Infinity are numbers; a whole number is a BigInt, exact however long it is, and one written with a
 * fraction or an exponent a PyFloat (20000.0 stays 20000.0); an object is a Map, in the order of its keys whatever they
 * look like. A byte order mark is not JSON, as for Python.
 */
function loads(text) {
  const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
  const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
  const WORDS = [['null', null], ['true', true], ['false', false], ['NaN', NaN], ['Infinity', Infinity],
    ['-Infinity', -Infinity]];
  let i = 0;
  const fail = () => { throw new JSONDecodeError(`not JSON at ${i}`); };
  const skip = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i += 1; };
  const string = () => {
    i += 1;
    let out = '';
    for (;;) {
      if (i >= text.length) fail();
      const c = text[i];
      if (c === '"') { i += 1; return out; }
      if (c.charCodeAt(0) < 0x20) fail();
      if (c !== '\\') { out += c; i += 1; continue; }
      const e = text[i + 1];
      if (e === 'u') {
        const hex = text.slice(i + 2, i + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail();
        out += String.fromCharCode(parseInt(hex, 16));
        i += 6;
      } else if (e !== undefined && Object.prototype.hasOwnProperty.call(ESCAPES, e)) {
        out += ESCAPES[e];
        i += 2;
      } else fail();
    }
  };
  const value = () => {
    const c = text[i];
    if (c === '"') return string();
    if (c === '{') {
      const obj = new Map();
      i += 1;
      skip();
      if (text[i] === '}') { i += 1; return obj; }
      for (;;) {
        if (text[i] !== '"') fail();
        const key = string();
        skip();
        if (text[i] !== ':') fail();
        i += 1;
        skip();
        obj.set(key, value());
        skip();
        if (text[i] === '}') { i += 1; return obj; }
        if (text[i] !== ',') fail();
        i += 1;
        skip();
      }
    }
    if (c === '[') {
      const arr = [];
      i += 1;
      skip();
      if (text[i] === ']') { i += 1; return arr; }
      for (;;) {
        arr.push(value());
        skip();
        if (text[i] === ']') { i += 1; return arr; }
        if (text[i] !== ',') fail();
        i += 1;
        skip();
      }
    }
    for (const [word, v] of WORDS) {
      if (text.startsWith(word, i)) {
        i += word.length;
        return typeof v === 'number' ? new PyFloat(v) : v;
      }
    }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(text);
    if (!m) fail();
    i = NUMBER.lastIndex;
    return m[1] || m[2] ? new PyFloat(Number(m[0])) : BigInt(m[0]);
  };
  skip();
  const got = value();
  skip();
  if (i !== text.length) fail();
  return got;
}

/* json.dumps(value) of a value loads() gave or the hook built: a Map as an object in its order, a BigInt as the int it
   is, everything else as pycompat's json_dumps writes it. */
function dumps(v) {
  if (typeof v === 'bigint') return v.toString();
  if (Array.isArray(v)) return v.length ? `[${v.map(dumps).join(', ')}]` : '[]';
  if (isDict(v)) {
    const entries = entriesOf(v).filter(([, x]) => x !== undefined);
    return entries.length ? `{${entries.map(([k, x]) => `${json_dumps(k)}: ${dumps(x)}`).join(', ')}}` : '{}';
  }
  return json_dumps(v);
}

/* A value loads() gave as a caller of this module takes it: objects of no class for its Maps, numbers for its
   BigInts. */
function plainOf(v) {
  if (typeof v === 'bigint') return Number(v);
  if (Array.isArray(v)) return v.map(plainOf);
  if (v instanceof Map) {
    const o = Object.create(null);
    for (const [k, x] of v) o[k] = plainOf(x);
    return o;
  }
  return v;
}

const DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
/* json.load(open(path, encoding="utf-8")): bytes that are not UTF-8 fail, and a byte order mark stays and is
   refused. */
const readJson = (path) => loads(DECODER.decode(fs.readFileSync(path)));

/* --- The C library's clock --------------------------------------------------------------------------------------- */

/*
 * time.localtime() with TZ set to a value, as glibc computes it (time/tzset.c, time/tzfile.c): a TZ naming a zone
 * file, relative to TZDIR or absolute, is read from that file; otherwise TZ is a POSIX TZ string. Unset is
 * /etc/localtime, and empty is "Universal". What it gives is a struct_time: the nine fields by index, and tm_* by name
 * with tm_zone and tm_gmtoff.
 */

const SECSPERDAY = 86400;
const TZDEFAULT = '/etc/localtime';
const TZDEFRULES = 'posixrules';
/* Days before each month, and before the next year, in a common year and a leap year. */
const MON_YDAY = [
  [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365],
  [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335, 366],
];
const isleap = (y) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/* Days from 1970-01-01 to `y`-`m`-`d` of the proleptic Gregorian calendar. */
function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/* The broken-down time of `t` seconds since the epoch shifted by `offset` seconds (glibc __offtime): year, month 0-11,
   day, hour, minute, second, weekday 0 for Sunday, day of the year from 0. */
function offtime(t, offset) {
  const s = t + offset;
  const days = Math.floor(s / SECSPERDAY);
  let rem = s - days * SECSPERDAY;
  const hour = Math.floor(rem / 3600);
  rem -= hour * 3600;
  const min = Math.floor(rem / 60);
  const sec = rem - min * 60;
  const wday = (((4 + days) % 7) + 7) % 7;
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const mday = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mon = mp < 10 ? mp + 2 : mp - 10;
  const year = yoe + era * 400 + (mon <= 1 ? 1 : 0);
  return { year, mon, mday, hour, min, sec, wday, yday: days - daysFromCivil(year, 1, 1) };
}

/* sscanf's %hu at `i` of `s`: [value, end], or null when there is no number there. White space and a sign before the
   digits are taken, and the value is kept as an unsigned short keeps it. */
function scanHu(s, i) {
  let j = i;
  while (j < s.length && ' \t\n\v\f\r'.includes(s[j])) j += 1;
  let negative = false;
  if (s[j] === '+' || s[j] === '-') {
    negative = s[j] === '-';
    j += 1;
  }
  const start = j;
  while (j < s.length && s[j] >= '0' && s[j] <= '9') j += 1;
  if (j === start) return null;
  let v = Number(BigInt(s.slice(start, j)) % 65536n);
  if (negative) v = (65536 - v) % 65536;
  return [v, j];
}

/* sscanf(s + i, "%hu%n:%hu%n:%hu%n"): the numbers it read and how far the last one it read ended (i when none). */
function scanClock(s, i) {
  const got = [];
  let consumed = i;
  let at = i;
  for (let k = 0; k < 3; k += 1) {
    if (k > 0) {
      if (s[at] !== ':') break;
      at += 1;
    }
    const n = scanHu(s, at);
    if (!n) break;
    got.push(n[0]);
    [, at] = n;
    consumed = at;
  }
  return { got, consumed };
}

const isAlpha = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
const isDigit = (c) => c >= '0' && c <= '9';

/* An empty pair of rules, as __tzset_parse_tz starts from: unnamed UTC. */
const freshRules = () => [0, 1].map(() => ({ name: '', offset: 0, type: 'J0', m: 0, n: 0, d: 0, secs: 0 }));

/* glibc parse_tzname: the zone name at `p.i` of `s` into rule `r`. */
function parseTzname(s, p, r) {
  let j = p.i;
  while (j < s.length && isAlpha(s[j])) j += 1;
  let start = p.i;
  let len = j - start;
  if (len < 3) {
    j = p.i;
    if (s[j] !== '<') return false;
    j += 1;
    start = j;
    while (j < s.length && (isAlpha(s[j]) || isDigit(s[j]) || s[j] === '+' || s[j] === '-')) j += 1;
    len = j - start;
    if (s[j] !== '>' || len < 3) return false;
    j += 1;
  }
  r.name = s.slice(start, start + len);
  p.i = j;
  return true;
}

/* glibc parse_offset: the offset at `p.i` of `s` into rule `which` of `rules`. */
function parseOffset(s, p, rules, which) {
  let i = p.i;
  if (which === 0 && (i >= s.length || (s[i] !== '+' && s[i] !== '-' && !isDigit(s[i])))) return false;
  let sign = -1;
  if (s[i] === '+' || s[i] === '-') {
    sign = s[i] === '-' ? 1 : -1;
    i += 1;
  }
  p.i = i;
  const { got, consumed } = scanClock(s, i);
  if (got.length > 0) {
    const [hh, mm = 0, ss = 0] = got;
    rules[which].offset = sign * (Math.min(ss, 59) + Math.min(mm, 59) * 60 + Math.min(hh, 24) * 3600);
  } else if (which === 0) {
    rules[0].offset = 0;
    return false;
  } else rules[1].offset = rules[0].offset + 3600;
  p.i = consumed;
  return true;
}

/* glibc parse_rule: the date and time of the change at `p.i` of `s` into rule `which` of `rules`. */
function parseRule(s, p, rules, which) {
  let i = p.i;
  const r = rules[which];
  if (s[i] === ',') i += 1;
  if (s[i] === 'J' || isDigit(s[i] || '')) {
    r.type = s[i] === 'J' ? 'J1' : 'J0';
    if (r.type === 'J1') {
      i += 1;
      if (!isDigit(s[i] || '')) return false;
    }
    let j = i;
    while (j < s.length && isDigit(s[j])) j += 1;
    if (j === i) return false;
    const d = Number(s.slice(i, j));
    if (d > 365) return false;
    if (r.type === 'J1' && d === 0) return false;
    r.d = d;
    i = j;
  } else if (s[i] === 'M') {
    r.type = 'M';
    let at = i + 1;
    const got = [];
    for (let k = 0; k < 3; k += 1) {
      if (k > 0) {
        if (s[at] !== '.') break;
        at += 1;
      }
      const n = scanHu(s, at);
      if (!n) break;
      got.push(n[0]);
      [, at] = n;
    }
    if (got.length > 0) [r.m] = got;
    if (got.length > 1) [, r.n] = got;
    if (got.length > 2) [, , r.d] = got;
    if (got.length !== 3 || r.m < 1 || r.m > 12 || r.n < 1 || r.n > 5 || r.d > 6) return false;
    i = at;
  } else if (i >= s.length) {
    /* The rules of the United States since 2007, as glibc assumes when a TZ string names daylight time and no rule. */
    r.type = 'M';
    if (which === 0) Object.assign(r, { m: 3, n: 2, d: 0 });
    else Object.assign(r, { m: 11, n: 1, d: 0 });
  } else return false;

  if (i < s.length && s[i] !== '/' && s[i] !== ',') return false;
  if (s[i] === '/') {
    i += 1;
    if (i >= s.length) return false;
    const negative = s[i] === '-';
    if (negative) i += 1;
    const { got, consumed } = scanClock(s, i);
    const [hh = 2, mm = 0, ss = 0] = got;
    i = consumed;
    r.secs = (negative ? -1 : 1) * (hh * 3600 + mm * 60 + ss);
  } else r.secs = 2 * 3600;
  p.i = i;
  return true;
}

/* glibc __tzset_parse_tz: the two rules of POSIX TZ string `s`. With `posixrules`, a string that names daylight time
   and no rule takes its changes from the system's posixrules file, as glibc does: then a zone is returned instead. */
function parseTz(s, { posixrules = false } = {}) {
  const rules = freshRules();
  const p = { i: 0 };
  if (parseTzname(s, p, rules[0]) && parseOffset(s, p, rules, 0)) {
    if (p.i < s.length) {
      if (parseTzname(s, p, rules[1])) {
        parseOffset(s, p, rules, 1);
        if (posixrules && (p.i >= s.length || (s[p.i] === ',' && p.i + 1 === s.length))) {
          const zone = defaultZone(rules[0].name, rules[1].name, rules[0].offset, rules[1].offset);
          if (zone) return zone;
        }
      }
      if (parseRule(s, p, rules, 0)) parseRule(s, p, rules, 1);
    } else {
      rules[1].name = rules[0].name;
      rules[1].offset = rules[0].offset;
    }
  }
  return { rules };
}

/* glibc compute_change: when in `year` rule `r` changes, in seconds since the epoch. */
function computeChange(r, year) {
  let t = 0;
  if (year > 1970) {
    const q = (a, b) => Math.trunc(a / b);
    t = ((year - 1970) * 365 + (q(year - 1, 4) - q(1970, 4)) - (q(year - 1, 100) - q(1970, 100))
      + (q(year - 1, 400) - q(1970, 400))) * SECSPERDAY;
  }
  if (r.type === 'J1') {
    t += (r.d - 1) * SECSPERDAY;
    if (r.d >= 60 && isleap(year)) t += SECSPERDAY;
  } else if (r.type === 'J0') {
    t += r.d * SECSPERDAY;
  } else {
    const myday = MON_YDAY[isleap(year) ? 1 : 0];
    t += myday[r.m - 1] * SECSPERDAY;
    const m1 = ((r.m + 9) % 12) + 1;
    const yy0 = r.m <= 2 ? year - 1 : year;
    const yy1 = Math.trunc(yy0 / 100);
    const yy2 = yy0 % 100;
    let dow = (Math.trunc((26 * m1 - 2) / 10) + 1 + yy2 + Math.trunc(yy2 / 4) + Math.trunc(yy1 / 4) - 2 * yy1) % 7;
    if (dow < 0) dow += 7;
    let d = r.d - dow;
    if (d < 0) d += 7;
    for (let i = 1; i < r.n; i += 1) {
      if (d + 7 >= myday[r.m] - myday[r.m - 1]) break;
      d += 7;
    }
    t += d * SECSPERDAY;
  }
  return t - r.offset + r.secs;
}

/* glibc __tz_compute: which of the two rules holds at `t`, as { isdst, zone, gmtoff }. The changes are those of the
   year `t` falls in by UTC. */
function tzCompute(t, rules) {
  const { year } = offtime(t, 0);
  const c0 = computeChange(rules[0], year);
  const c1 = computeChange(rules[1], year);
  const isdst = c0 > c1 ? (t < c1 || t >= c0) : (t >= c0 && t < c1);
  const r = rules[isdst ? 1 : 0];
  return { isdst: isdst ? 1 : 0, zone: r.name, gmtoff: r.offset };
}

/* The NUL-ended name at `idx` of a zone file's names. */
function nameAt(names, idx) {
  const end = names.indexOf(0, idx);
  return names.toString('utf8', idx, end === -1 ? names.length : end);
}

/* glibc __tzfile_read: zone file `file` as { transitions, idxs, types, names, leaps, spec }, or null when it cannot be
   read or is not one. */
function readTzif(file) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (_) {
    return null;
  }
  const header = (at) => {
    if (buf.length < at + 44 || buf.toString('latin1', at, at + 4) !== 'TZif') return null;
    const n = (k) => buf.readUInt32BE(at + 20 + 4 * k);
    const h = { version: buf[at + 4], isgmt: n(0), isstd: n(1), leaps: n(2), times: n(3), types: n(4), chars: n(5) };
    if (h.isstd > h.types || h.isgmt > h.types) return null;
    return h;
  };
  let at = 0;
  let h = header(at);
  if (!h) return null;
  let width = 4;
  if (h.version !== 0) {
    at += 44 + h.times * 5 + h.types * 6 + h.chars + h.leaps * 8 + h.isstd + h.isgmt;
    h = header(at);
    if (!h) return null;
    width = 8;
  }
  let pos = at + 44;
  const data = h.times * (width + 1) + h.types * 6 + h.chars + h.leaps * (width + 4) + h.isstd + h.isgmt;
  if (buf.length < pos + data) return null;
  let spec = null;
  if (width === 8) {
    const footer = buf.length - (pos + data);
    if (footer < 2) return null;
  }
  const time = (p) => (width === 8 ? Number(buf.readBigInt64BE(p)) : buf.readInt32BE(p));
  const transitions = [];
  for (let i = 0; i < h.times; i += 1) transitions.push(time(pos + i * width));
  pos += h.times * width;
  const idxs = [];
  for (let i = 0; i < h.times; i += 1) {
    if (buf[pos + i] >= h.types) return null;
    idxs.push(buf[pos + i]);
  }
  pos += h.times;
  const types = [];
  for (let i = 0; i < h.types; i += 1) {
    const isdst = buf[pos + 4];
    const idx = buf[pos + 5];
    if (isdst > 1 || idx > h.chars) return null;
    types.push({ offset: buf.readInt32BE(pos), isdst, idx, isstd: false, isgmt: false });
    pos += 6;
  }
  const names = buf.subarray(pos, pos + h.chars);
  pos += h.chars;
  const leaps = [];
  for (let i = 0; i < h.leaps; i += 1) {
    leaps.push({ transition: time(pos), change: buf.readInt32BE(pos + width) });
    pos += width + 4;
  }
  for (let i = 0; i < h.isstd; i += 1) types[i].isstd = buf[pos + i] !== 0;
  pos += h.isstd;
  for (let i = 0; i < h.isgmt; i += 1) types[i].isgmt = buf[pos + i] !== 0;
  pos += h.isgmt;
  if (width === 8 && buf[pos] === 0x0a) {
    const raw = buf.subarray(pos + 1, buf.length - 1);
    const nul = raw.indexOf(0);
    const text = raw.toString('utf8', 0, nul === -1 ? raw.length : nul);
    spec = text || null;
  }
  return { transitions, idxs, types, names, leaps, spec };
}

/* glibc __tzfile_default: the posixrules zone with its two kinds of time renamed `std` and `dst` and moved to offsets
   `stdoff` and `dstoff`, or null when there is no such file or it has fewer than two types. */
function defaultZone(std, dst, stdoff, dstoff) {
  const zone = readZone(TZDEFRULES);
  if (!zone || zone.types.length < 2) return null;
  const { ruleStd, ruleDst } = ruleOffsets(zone);
  let isdst = 0;
  for (let i = 0; i < zone.transitions.length; i += 1) {
    const type = zone.types[zone.idxs[i]];
    zone.idxs[i] = type.isdst;
    if (type.isgmt) { /* in UTC already */ } else if (isdst && !type.isstd) zone.transitions[i] += dstoff - ruleDst;
    else zone.transitions[i] += stdoff - ruleStd;
    isdst = type.isdst;
  }
  zone.types = [
    { offset: stdoff, isdst: 0, idx: 0, isstd: false, isgmt: false },
    { offset: dstoff, isdst: 1, idx: Buffer.byteLength(std) + 1, isstd: false, isgmt: false },
  ];
  zone.names = Buffer.concat([Buffer.from(std), Buffer.from([0]), Buffer.from(dst), Buffer.from([0])]);
  return zone;
}

/* The standard and daylight offsets the last transitions of `zone` use (glibc's rule_stdoff and rule_dstoff). */
function ruleOffsets(zone) {
  const n = zone.transitions.length;
  if (n === 0) return { ruleStd: zone.types[0].offset, ruleDst: zone.types[0].offset };
  let ruleStd = 0;
  let ruleDst = 0;
  let stdSet = false;
  let dstSet = false;
  for (let i = n - 1; i >= 0; i -= 1) {
    const type = zone.types[zone.idxs[i]];
    if (!stdSet && !type.isdst) {
      stdSet = true;
      ruleStd = type.offset;
    } else if (!dstSet && type.isdst) {
      dstSet = true;
      ruleDst = type.offset;
    }
    if (stdSet && dstSet) break;
  }
  if (!dstSet) ruleDst = ruleStd;
  return { ruleStd, ruleDst };
}

/* The zone file glibc reads for `name`: an absolute path as it is, anything else under TZDIR (the environment's, where
   glibc reads it, else /usr/share/zoneinfo). */
function readZone(name) {
  if (name === '') return null;
  let file = name;
  if (name[0] !== '/') {
    const env = process.platform === 'linux' ? process.env.TZDIR : undefined;
    file = `${env ? env : '/usr/share/zoneinfo'}/${name}`;
  }
  return readTzif(file);
}

/* What the C library makes of TZ value `tz` (undefined when TZ is not set): a zone read from a file, or the rules of a
   POSIX TZ string. */
function zoneOf(tz) {
  let value = tz === undefined || tz === null ? null : String(tz);
  if (value === '') value = 'Universal';
  if (value !== null && value[0] === ':') value = value.slice(1);
  const name = value === null ? TZDEFAULT : value;
  const zone = readZone(name);
  if (zone) return zone;
  if (name === '' || name === TZDEFAULT) {
    const rules = freshRules();
    rules[0].name = 'UTC';
    rules[1].name = 'UTC';
    return { rules };
  }
  return parseTz(name, { posixrules: true });
}

/* glibc __tzfile_compute and the leap seconds after it: { isdst, zone, gmtoff, correction, hit } of `zone` at `t`. */
function zoneAt(zone, t) {
  const { transitions, idxs, types } = zone;
  const n = transitions.length;
  let type;
  let found = null;
  if (n === 0 || t < transitions[0]) {
    type = 0;
    while (type < types.length && types[type].isdst) type += 1;
    if (type === types.length) type = 0;
  } else if (t >= transitions[n - 1]) {
    if (zone.spec === null) type = idxs[n - 1];
    // Past the last transition the zone file's own TZ string decides, names and all, also for the posixrules zone
    // a TZ string without rules stands on (glibc 2.26; later versions give that one TZ's names here).
    else found = tzCompute(t, parseTz(zone.spec).rules);
  } else {
    let lo = 0;
    let hi = n - 1;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (t < transitions[mid]) hi = mid;
      else lo = mid;
    }
    type = idxs[t < transitions[hi] ? lo : hi];
  }
  if (!found) {
    const info = types[type];
    found = { isdst: info.isdst, zone: nameAt(zone.names, info.idx), gmtoff: info.offset };
  }
  let correction = 0;
  let hit = 0;
  const { leaps } = zone;
  let i = leaps.length;
  while (i > 0 && t < leaps[i - 1].transition) i -= 1;
  if (i > 0) {
    i -= 1;
    correction = leaps[i].change;
    if (t === leaps[i].transition && leaps[i].change > (i === 0 ? 0 : leaps[i - 1].change)) {
      hit = 1;
      while (i > 0 && leaps[i].transition === leaps[i - 1].transition + 1 && leaps[i].change === leaps[i - 1].change + 1) {
        hit += 1;
        i -= 1;
      }
    }
  }
  return { ...found, correction, hit };
}

/* time.localtime's argument as a time_t: rounded down, the current time for None. */
function timeT(now) {
  if (now === null || now === undefined) return Math.floor(Date.now() / 1000);
  if (typeof now === 'boolean') return Number(now);
  const n = now instanceof PyFloat ? now.value : now;
  if (typeof n !== 'number') throw new TypeError(`an integer is required (got type ${typeName(now)})`);
  if (Number.isNaN(n)) throw new ValueError('Invalid value NaN (not a number)');
  if (!Number.isFinite(n)) throw new OverflowError('timestamp out of range for platform time_t');
  return Math.floor(n);
}

/* time.localtime(now) with TZ at `tz`, as a struct_time. */
function localtime(now, tz) {
  const t = timeT(now);
  const zone = zoneOf(tz);
  const at = zone.rules ? { ...tzCompute(t, zone.rules), correction: 0, hit: 0 } : zoneAt(zone, t);
  const b = offtime(t, at.gmtoff - at.correction);
  const fields = [b.year, b.mon + 1, b.mday, b.hour, b.min, b.sec + at.hit, (b.wday + 6) % 7, b.yday + 1, at.isdst];
  const names = ['tm_year', 'tm_mon', 'tm_mday', 'tm_hour', 'tm_min', 'tm_sec', 'tm_wday', 'tm_yday', 'tm_isdst'];
  names.forEach((name, i) => { Object.defineProperty(fields, name, { value: fields[i], enumerable: false }); });
  Object.defineProperty(fields, 'tm_zone', { value: at.zone, enumerable: false });
  Object.defineProperty(fields, 'tm_gmtoff', { value: at.gmtoff, enumerable: false });
  return fields;
}

/* time.strftime(format, t) for the C locale, for the directives the hook writes. */
function strftime(format, t) {
  const two = (n) => String(n).padStart(2, '0');
  return format.replace(/%([aYmdHM%])/g, (all, c) => {
    if (c === 'a') return WEEKDAYS[t[6]];
    if (c === 'Y') return String(t[0]);
    if (c === 'm') return two(t[1]);
    if (c === 'd') return two(t[2]);
    if (c === 'H') return two(t[3]);
    if (c === 'M') return two(t[4]);
    return '%';
  });
}

/* --- The hook ---------------------------------------------------------------------------------------------------- */

const ZONE_FILE = 'client-time-zone.json';
// Each machine's file of the zone, <machine>.json, as shared/host/hook-settings.js zoneFile() names it: machines that
// share the home folder share this folder too, and each has a reader of its own. ZONE_FILE, one file for every
// machine, is read when this machine has none.
const ZONE_DIR = 'client-time-zone';
// An IANA name as Intl reports it. It becomes a path under the zone database, so nothing that could climb out of it.
// Its $ is Python's, which also matches before a final newline: zone_name_ok() applies it so.
const ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;
const ZONE_DIRS = ['/usr/share/zoneinfo', '/usr/lib/zoneinfo', '/usr/share/lib/zoneinfo'];
// How far the context may grow past the last telling before it is said again. Distance in tokens is what pushes it out
// of attention, not time or the number of messages; at this spacing a 1M window hears it about ten times between
// compactions, a 200K window once or twice.
const REPEAT_TOKENS = 100000;

/* ZONE_NAME.match(zone) with Python's $, which also takes a single newline at the end. */
const zone_name_ok = (zone) => Boolean(match(ZONE_NAME, zone) || (zone.endsWith('\n') && match(ZONE_NAME, zone.slice(0, -1))));

/* Where the zone may be, in the order it is looked for: this machine's file, then ZONE_FILE. */
const zone_files = kw(['directory'], 1, function zone_files(directory) {
  let own;
  try {
    // eslint-disable-next-line global-require
    own = require('./proc_alive').machine_name();
  } catch (_) {
    own = '';
  }
  const files = truthy(own) && own !== '.' && own !== '..' ? [join(directory, ZONE_DIR, `${own}.json`)] : [];
  return [...files, join(directory, ZONE_FILE)];
});

const reported_zone = kw(['directory'], 0, function reported_zone(directory = null) {
  for (const path of zone_files(truthy(directory) ? directory : data_dir())) {
    let given;
    try {
      given = readJson(path);
    } catch (_) {
      continue;
    }
    const zone = isDict(given) ? dictGet(given, 'timeZone') : null;
    if (typeof zone === 'string' && zone_name_ok(zone)) return zone;
  }
  return '';
});

/* `now` as a local time in `zone`, or null when this machine cannot say.

   A name the C library does not find is read as UTC without complaint, so the zone file has to be there first: a wrong
   time stated with confidence is worse than none. */
const clock_in = kw(['zone', 'now'], 2, function clock_in(zone, now) {
  if (WINDOWS || !ZONE_DIRS.some((d) => isfile(join(d, zone)))) return null;
  return localtime(now, zone);
});

/* The user's local time and this machine's at `now`, or null when there is nothing to tell. */
const clocks = kw(['zone', 'now'], 2, function clocks(zone, now) {
  const theirs = truthy(zone) ? clock_in(zone, now) : null;
  if (theirs === null) return null;
  const ours = localtime(now, process.env.TZ);
  return theirs.tm_gmtoff === ours.tm_gmtoff ? null : [theirs, ours];
});

const offset = kw(['seconds'], 1, function offset(seconds) {
  if (!isNumber(seconds)) throw new TypeError(`'<' not supported between instances of '${typeName(seconds)}' and 'int'`);
  const value = numberOf(seconds);
  const sign = value < 0 ? '-' : '+';
  if (Number.isNaN(value)) throw new ValueError('cannot convert float NaN to integer');
  if (!Number.isFinite(value)) throw new OverflowError('cannot convert float infinity to integer');
  const s = Math.abs(Math.trunc(value));
  const two = (n) => String(n).padStart(2, '0');
  return `UTC${sign}${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}`;
});

/* The zone's abbreviation and offset, leaving out an abbreviation that is only the offset again ("+04"). */
const named = kw(['t'], 1, function named(t) {
  const abbr = attrOr(t, 'tm_zone', '') || '';
  const first = [...abbr][0];
  return first !== undefined && /^\p{L}$/u.test(first) ? `${abbr}, ${offset(attr(t, 'tm_gmtoff'))}` : offset(attr(t, 'tm_gmtoff'));
});

const sentence = kw(['zone', 'theirs', 'ours'], 3, function sentence(zone, theirs, ours) {
  const theirName = named(theirs);
  const theirTime = strftime('%a %Y-%m-%d %H:%M', theirs);
  const ourName = attrOr(ours, 'tm_zone', '') || 'local time';
  const ourOffset = offset(attr(ours, 'tm_gmtoff'));
  return `The user is in ${zone} (${theirName}), where it is now ${theirTime}. This machine runs on ${ourName} (${ourOffset}): `
    + '`date`, file times and log lines here are in that zone, and so is the date '
    + `${AGENT} gives as today. Say times and dates to the user in their zone, converting any you read here.`;
});

/* What to tell the model about `zone` at `now`; empty when there is nothing to tell. */
const describe = kw(['zone', 'now'], 2, function describe(zone, now) {
  const found = clocks(zone, now);
  return found ? sentence(zone, ...found) : '';
});

const seen = kw(['theirs', 'ours', 'context'], 3, function seen(theirs, ours, context) {
  return { offset: attr(theirs, 'tm_gmtoff'), theirDate: strftime('%Y-%m-%d', theirs), ourDate: strftime('%Y-%m-%d', ours), context };
});

/* Why the zone has to be said again on this message, or "" when what was said last still stands. */
const due = kw(['told', 'now_seen'], 2, function due(told, now_seen) {
  if (!isDict(told)) return 'not told yet';
  if (!pyEq(dictGet(told, 'offset'), item(now_seen, 'offset'))) return 'the offset changed';
  if (!pyEq(dictGet(told, 'theirDate'), item(now_seen, 'theirDate'))
    || !pyEq(dictGet(told, 'ourDate'), item(now_seen, 'ourDate'))) return 'a date turned over';
  const last = dictGet(told, 'context');
  if (isInt(last) && minus(item(now_seen, 'context'), last) >= REPEAT_TOKENS) return 'the context grew';
  return '';
});

/* What was said last, per conversation, beside where its plan would go; swept with it (SIDE_SUFFIXES in
   src/workplan.js). */
const told_file = kw(['payload', 'directory'], 1, function told_file(payload, directory = null) {
  const plan = plan_file(payload, directory);
  return truthy(plan) ? side_file(plan, TOLD_SUFFIX) : null;
});

/* The record at `path` as loads() reads it, or null. */
function readTold(path) {
  try {
    return readJson(path);
  } catch (_) {
    return null;
  }
}

const read_told = kw(['path'], 1, function read_told(path) {
  return plainOf(readTold(path));
});

const write_told = kw(['path', 'value'], 2, function write_told(path, value) {
  write_quietly(path, dumps(value));
  return null;
});

/* The sentence for this event, recording that it was said; empty when nothing is to be said. */
const respond = kw(['payload', 'now', 'directory'], 2, function respond(payload, now, directory = null) {
  const limits = settings(directory);
  if (!truthy(limits.tellTimeZone)) return '';
  const zone = reported_zone(directory);
  const found = clocks(zone, now);
  if (!found) return '';
  const event = dictGet(payload, 'hook_event_name', 'UserPromptSubmit');
  const tail = open_tail(dictGet(payload, 'transcript_path'));
  const path = told_file(payload, directory);
  let now_seen;
  if (event === 'SessionStart') {
    // After a compaction this is one more instruction in a conversation that may be relaying another model word
    // for word, which is what the quiet pattern is for (quietWhenReplyMatches in plan_common.js).
    if (latest_reply_matches(tail, limits.quietWhenReplyMatches)) return '';
    // The transcript's last usage is still the context from before the compaction, so the count starts again here.
    // That reading is kept: every message until the next model call reads the same figure, and taken at its word it
    // would say the context had grown by all of it at once.
    now_seen = seen(...found, 0);
    const before = current_context(tail);
    if (truthy(before)) now_seen.compactedFrom = before;
  } else {
    const told = truthy(path) ? readTold(path) : null;
    let context = current_context(tail);
    if (!truthy(context)) context = 0;
    let before = isDict(told) ? dictGet(told, 'compactedFrom') : null;
    if (isInt(before) && atLeast(context, before)) context = 0;
    else before = null;
    now_seen = seen(...found, context);
    if (before !== null) now_seen.compactedFrom = before;
    if (truthy(path) && !due(told, now_seen)) {
      if (isDict(told) && hasKey(told, 'compactedFrom') && before === null) {
        // The first reading from after the compaction: from here on the context counts as it reads.
        write_told(path, new Map(entriesOf(told).filter(([k]) => k !== 'compactedFrom')));
      }
      return '';
    }
  }
  // Recorded as told either way, so that it is looked for again only when something makes a telling due.
  if (agent_told(tail, zone)) {
    if (truthy(path)) write_told(path, { ...now_seen, by: TOLD_BY });
    return '';
  }
  if (truthy(path)) write_told(path, now_seen);
  return sentence(zone, ...found);
});

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  const text = respond(payload, Date.now() / 1000);
  if (text) {
    io.out(`${json_dumps({ hookSpecificOutput: {
      hookEventName: dictGet(payload, 'hook_event_name', 'UserPromptSubmit'), additionalContext: text } })}\n`);
  }
  return 0;
}

function selftest(io) {
  const { EXAMPLE_SESSION_ID } = planPath;
  const failures = [];

  const check = (label, cond) => {
    io.out(`${cond ? 'PASS ' : 'FAIL '}${label}\n`);
    if (!cond) failures.push(label);
  };
  const example_id = (n) => EXAMPLE_SESSION_ID.slice(0, -1) + String(n);
  const finish = () => {
    if (failures.length) {
      io.out(`${failures.length} checks failed\n`);
      return 1;
    }
    io.out('all checks pass\n');
    return 0;
  };

  // Windows has no time.tzset.
  if (WINDOWS) {
    check('without time.tzset nothing is said', describe('America/Los_Angeles', Date.now() / 1000) === '');
    io.out('SKIP the rest: this Python has no time.tzset\n');
    return finish();
  }

  // 2026-10-18 16:41 UTC: summer time in Los Angeles.
  const summer = 1792341660;
  // 2026-12-18 16:41 UTC: winter time there.
  const winter = summer + 61 * 86400;
  process.env.TZ = 'UTC';
  const said = describe('America/Los_Angeles', summer);
  check('another zone is described with its offset and local time',
    said.includes('America/Los_Angeles (PDT, UTC-07:00)') && said.includes('Sun 2026-10-18 09:41'));
  check('and the machine\'s zone is named', said.includes('This machine runs on UTC (UTC+00:00)'));
  check('the offset follows the date', describe('America/Los_Angeles', winter).includes('(PST, UTC-08:00)'));
  check('half hours are kept', describe('Asia/Kolkata', summer).includes('UTC+05:30'));
  check('an abbreviation that only repeats the offset is left out', describe('Asia/Dubai', summer).includes('(UTC+04:00)'));
  check('the same offset under another name says nothing', describe('Etc/UTC', summer) === '');
  check('a name the machine has no zone file for says nothing', describe('Mars/Olympus_Mons', summer) === '');
  check('no zone says nothing', describe('', summer) === '');
  process.env.TZ = 'America/Los_Angeles';
  check('a machine in the user\'s own zone says nothing', describe('America/Los_Angeles', summer) === '');
  check('and the machine\'s TZ is put back afterwards', process.env.TZ === 'America/Los_Angeles'
    && localtime(summer, process.env.TZ).tm_hour === 9);
  process.env.TZ = 'UTC';

  const tmp = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'tmp'));
  try {
    const write = (name, value) => fs.writeFileSync(nodePath.join(tmp, name), value, 'utf8');
    check('no file reads as no zone', reported_zone(tmp) === '');
    write(ZONE_FILE, json_dumps({ timeZone: '../../etc/passwd' }));
    check('a name that climbs out of the zone database is refused', reported_zone(tmp) === '');
    write(ZONE_FILE, '{');
    check('a half-written file reads as no zone', reported_zone(tmp) === '');
    write(ZONE_FILE, json_dumps({ timeZone: 'America/Los_Angeles' }));
    check('the reported zone is read', reported_zone(tmp) === 'America/Los_Angeles');

    const transcript = nodePath.join(tmp, 't.jsonl');
    const context = (tokens) => write('t.jsonl', `${fixture_usage(tokens)}\n`);

    const message = { hook_event_name: 'UserPromptSubmit', session_id: example_id(0), transcript_path: transcript };
    context(20000);
    check('the first message of a conversation is told', respond(message, summer, tmp) !== '');
    check('and the next one is not', respond(message, summer + 600, tmp) === '');
    context(20000 + REPEAT_TOKENS - 1);
    check('nor while the context has grown less than the spacing', respond(message, summer + 1200, tmp) === '');
    context(20000 + REPEAT_TOKENS);
    check('it is said again once the context has grown by the spacing', respond(message, summer + 1800, tmp) !== '');
    check('and then not again at the same size', respond(message, summer + 2400, tmp) === '');
    // 00:05 UTC the next day: the machine's date has turned over and the user's has not.
    check('the machine\'s date turning over says it again', respond(message, summer + 7 * 3600 + 24 * 60, tmp) !== '');
    // 00:05 in Los Angeles: now the user's turns over.
    check('and so does the user\'s', respond(message, summer + 14 * 3600 + 24 * 60, tmp) !== '');
    const compacted = { ...message, hook_event_name: 'SessionStart', source: 'compact' };
    check('a compaction always says it', respond(compacted, summer + 14 * 3600 + 30 * 60, tmp) !== '');
    check('and the message after it, still reading the context from before the compaction, is not told again',
      respond(message, summer + 14 * 3600 + 35 * 60, tmp) === '');
    context(30000);
    check('and the count starts again from there', respond(message, summer + 14 * 3600 + 40 * 60, tmp) === '');
    context(REPEAT_TOKENS - 1);
    check('  counting from the compaction', respond(message, summer + 14 * 3600 + 45 * 60, tmp) === '');
    context(REPEAT_TOKENS);
    check('  until the context has grown by the spacing', respond(message, summer + 14 * 3600 + 50 * 60, tmp) !== '');
    context(80000);
    respond(compacted, summer + 14 * 3600 + 55 * 60, tmp);
    respond(message, summer + 14 * 3600 + 56 * 60, tmp);
    context(20000);
    respond(message, summer + 14 * 3600 + 57 * 60, tmp);
    context(REPEAT_TOKENS);
    check('once a reading from after the compaction is seen, the one from before it no longer reads as zero',
      respond(message, summer + 14 * 3600 + 58 * 60, tmp) !== '');
    check('a change of offset says it again', respond(message, winter, tmp) !== '');

    // Where the agent tells the model the zone itself, its own telling counts until a compaction.
    const agent_says = (zone) => write('t.jsonl', `${[fixture_agent_told(zone), fixture_usage(20000)].join('\n')}\n`);
    if (fixture_agent_told('UTC')) {
      const fresh = { ...message, session_id: example_id(2) };
      agent_says('America/Los_Angeles');
      check('where the agent told the model the same zone, nothing is said', respond(fresh, summer, tmp) === '');
      check('and nothing on the next message either', respond(fresh, summer + 600, tmp) === '');
      agent_says('Europe/Paris');
      check('the agent\'s message naming another zone does not count',
        respond({ ...message, session_id: example_id(3) }, summer, tmp) !== '');
      agent_says('America/Los_Angeles');
      fs.appendFileSync(transcript, `${fixture_compacted()}\n`, 'utf8');
      check('nor does one from before a compaction',
        respond({ ...message, session_id: example_id(4) }, summer, tmp) !== '');
    }
    check('a message with no session id is still told', respond({ ...message, session_id: '' }, summer, tmp) !== '');
    write('config.json', json_dumps({ tellTimeZone: false }));
    check('the setting off says nothing even to a new conversation',
      respond({ ...message, session_id: example_id(1) }, summer, tmp) === '');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  return finish();
}

module.exports = {
  ZONE_FILE, ZONE_DIR, ZONE_NAME, ZONE_DIRS, REPEAT_TOKENS, zone_files, reported_zone, clock_in, clocks, offset, named,
  sentence, describe, seen, due, told_file, read_told, write_told, respond, main, selftest,
};

if (require.main === module) run_cli((argv, io) => (argv[0] === '--selftest' ? selftest(io) : main(argv, io)));
