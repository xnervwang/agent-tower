// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/inject-work-plan.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Put this conversation's work plan in front of the model, every turn.
 *
 * This is the load-bearing half of the plugin, and the reason it is a hook rather than part of the skill: a skill is
 * loaded only when its description matches the request, so it is usually absent on exactly the turn that wanders off -
 * which is the only turn where being reminded of the main line matters. So whatever a model has to know in order to keep
 * the plan right is said here, and the skill is where it is explained at length.
 *
 * Only the open rows are injected. The closed ones are history; sending them every turn would cost context to say
 * nothing, and the file itself is there for anyone who wants the whole thing.
 *
 * Every turn gets something, so that the plan stays in front of the model, but only what changed is said at length:
 *
 *   - the whole block, with the explanation of the states and of the row command, on a conversation's first injection
 *     and on the first one after each compaction (COMPACTED_SUFFIX, written by resume-work-plan);
 *   - on other turns a short head in its place;
 *   - one line, with how many rows are doing and waiting and where the file is, when the rows are what they were at the
 *     last injection apart from how long they have been in their state. What was last shown is kept beside the plan
 *     (INJECTED_SUFFIX). The brief is not compared: the agent writes its status at the end of most turns that did work, so
 *     counting it would leave almost no plan unchanged.
 *
 * While the brief is on, each of the three ends with a sentence asking for the status before the final reply
 * (plan_agent.status_ahead). Left to the end of the turn, it is written only when nudge-work-plan asks, and an agent
 * answers that request with two more model calls, each sending the whole context again; asked for at the start, it goes
 * out beside the turn's other calls. The request at the end stays, for the turn that forgot.
 *
 * A `doing` row and a row asking the user carry their note or question, cut at NOTED_CHARS; a `waiting` row that names
 * what it waits for (`awaits`, plan_common.AWAITS_ON) carries that conversation's title and key or that row's number and
 * title; every other row is its title, cut at TITLE_CHARS. When the row another row waits for is closed or missing, the
 * text says so, so that the waiting row is picked up again. The whole text stays within MAX_CHARS, the brief included, and
 * says how many open rows it left out. Claude Code saves a hook's output of more than 10,000 characters to a file and
 * shows the model the first 2,000, which for a long plan is a few of its rows.
 *
 * Silence is the normal case. A conversation that keeps no plan gets nothing, so installing this plugin costs nothing
 * until something starts writing one.
 *
 * A conversation no supervisor manages, of an agent that can rename it, is also reminded to keep its title up to date
 * (TITLE_HINT), at two moments: the first injection after a compaction, and the first that finds a new top-level row (the
 * count kept beside the plan with what was last shown) when the title record (plan_common.read_title) is a day old or
 * there is none. A managed conversation is renamed by its supervisor, so it is not reminded. Whether one is managed comes
 * from the supervisors' table where the plugin ships steward_table.js beside this file; without it, no conversation
 * counts as managed.
 *
 * It also leaves a mark beside the plan saying which turn this is and when it began, for the hooks that watch the turn:
 * remind-work-plan after tool calls, and nudge-work-plan at its end, which takes the turn's start from it. The mark is
 * written as soon as the plan has been read, before the check that may skip injecting: a plan whose rows are all closed
 * injects nothing, but those hooks still need the mark for new work started in that turn. A conversation with no plan,
 * or one whose plan does not parse, gets no mark.
 *
 * The plan and the files beside it are read as Python's json reads them (loads() below), so that a number written with
 * a fraction stays a float: str() of a title of 5.0 is "5.0", and a count of 3.0 is no int. A row's state is looked up
 * by Python's rules for a dict key: a list or an object there raises TypeError, as Python's hash() does.
 */
const fs = require('fs');
const nodePath = require('path');
const zlib = require('zlib');
const { PyFloat, py_float, json_dumps, run_cli } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['AWAITS_WORD', 'CLOSED_STATES', 'COMPACTED_SUFFIX', 'INJECTED_SUFFIX', 'OPEN_STATES', 'QUESTION_WORD',
  'STATUS_PARTS', 'TITLE_EVERY', 'TURN_FIELD', 'WAITING_ON', 'WAITING_ON_WORD', 'any_in', 'awaits_of', 'brief_of',
  'children', 'epoch', 'launcher_quoted', 'listed', 'plan_file', 'peer_message', 'read_payload', 'read_title',
  'row_command', 'row_gist', 'row_help', 'settings', 'side_file', 'status_ahead', 'steward_notice', 'write_quietly',
  'write_turn'];
/* A name the module does not have fails the require, as a missing name fails a Python import, rather than surfacing as
   a TypeError later. */
for (const name of IMPORTED) {
  if (planPath[name] === undefined) {
    const e = new Error(`cannot import name '${name}' from 'plan_path'`);
    e.name = 'ImportError';
    throw e;
  }
}
const {
  AWAITS_WORD, CLOSED_STATES, COMPACTED_SUFFIX, INJECTED_SUFFIX, OPEN_STATES, QUESTION_WORD, STATUS_PARTS, TITLE_EVERY,
  TURN_FIELD, WAITING_ON, WAITING_ON_WORD, any_in, awaits_of, brief_of, children, epoch, launcher_quoted, listed,
  plan_file, peer_message, read_payload, read_title, row_command, row_gist, row_help, settings, side_file, status_ahead,
  steward_notice, write_quietly, write_turn,
} = planPath;

/* --- The few Python semantics the code below relies on ------------------------------------------------------------ */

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
  if (typeof v === 'bigint') return 'int';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key, fallback) on a dict, raising what Python raised when `d` is not one. */
function get(d, key, fallback = null) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return has(d, key) && d[key] !== undefined ? d[key] : fallback;
}
/* d[key] = value, for any key, "__proto__" included. */
function put(d, key, value) {
  Object.defineProperty(d, key, { value, writable: true, enumerable: true, configurable: true });
}

/* The value of a number Python compares as one (int, float, bool), or undefined for anything else. */
function numeric(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' || typeof v === 'bigint') return v;
  if (v instanceof PyFloat) return v.value;
  return undefined;
}
const num = (v) => (v instanceof PyFloat ? v.value : v);

/* Whether Python takes `v` as true. */
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'bigint') return v !== 0n;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return true;
}

/* a == b as Python compares two values json.load gave: an int, a float and a bool by value, a list and a dict item by
   item; a value is equal to itself first, as Python's containers compare it, so the same NaN is equal to itself. */
function pyEq(a, b) {
  if (a === b) return true;
  const x = numeric(a);
  const y = numeric(b);
  if (x !== undefined || y !== undefined) {
    if (x === undefined || y === undefined) return false;
    if (typeof x === 'bigint' && typeof y === 'bigint') return x === y;
    if (typeof x === 'bigint' || typeof y === 'bigint') {
      const f = typeof x === 'bigint' ? y : x;
      return Number.isInteger(f) && BigInt(f) === (typeof x === 'bigint' ? x : y);
    }
    return x === y;
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => pyEq(v, b[i]));
  if (isDict(a) && isDict(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => has(b, k) && pyEq(a[k], b[k]));
  }
  return false;
}

/* What a dict keys `v` by: values Python takes as the same key (1, 1.0 and True; every NaN json.load gives, which is
   one object) give the same text. A list or a dict raises the TypeError hash() raises. */
function hashKey(v) {
  if (typeof v === 'string') return `s${v}`;
  if (v === null || v === undefined) return 'n';
  const x = numeric(v);
  if (x === undefined) throw new TypeError(`unhashable type: '${typeName(v)}'`);
  if (typeof x === 'bigint') return `i${x}`;
  if (Number.isNaN(x)) return 'nan';
  return Number.isInteger(x) ? `i${BigInt(x)}` : `f${x}`;
}

/* `v in seq` for a tuple of strings: only a str equals a str. */
const among = (v, seq) => typeof v === 'string' && seq.includes(v);

/* The characters str.isspace() is true of, which strip() and split() take away. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
  + '\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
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

/* len(s), in code points. */
const cpLength = (s) => [...s].length;

/* s[:end], in code points; a negative `end` counts from the end, as Python's does. */
function cpHead(s, end) {
  const points = [...s];
  const n = end < 0 ? Math.max(0, points.length + end) : Math.min(end, points.length);
  return points.slice(0, n).join('');
}

const NOT_PRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;

/* repr(s) of a str. */
function reprStr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    const hex = (w) => cp.toString(16).padStart(w, '0');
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

/* repr(v) and str(v) of a value loads() gave, or one a caller gave. */
function pyRepr(v) {
  return typeof v === 'string' ? reprStr(v) : pyStr(v);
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
  if (typeof v === 'object') return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* "%d" % n. */
function pyD(n) {
  if (typeof n === 'boolean') return n ? '1' : '0';
  if (typeof n === 'bigint') return String(n);
  const x = num(n);
  if (typeof x !== 'number') throw new TypeError(`%d format: a number is required, not ${typeName(n)}`);
  if (Number.isNaN(x)) throw pyError('ValueError', 'cannot convert float NaN to integer');
  if (!Number.isFinite(x)) throw pyError('OverflowError', 'cannot convert float infinity to integer');
  const t = Math.trunc(x);
  return Math.abs(t) < 1e21 ? String(t === 0 ? 0 : t) : BigInt(t).toString();
}

/* int(x) of a number. */
function pyInt(x) {
  const n = num(x);
  if (typeof n === 'bigint') return n;
  if (Number.isNaN(n)) throw pyError('ValueError', 'cannot convert float NaN to integer');
  if (!Number.isFinite(n)) throw pyError('OverflowError', 'cannot convert float infinity to integer');
  const t = Math.trunc(n);
  return t === 0 ? 0 : t;
}

/* An options object given last for the parameters `names`: a plain object with at least one key, all of them names.
   A Python keyword argument is a key of it, as pycompat.js says. */
function kw(names, impl) {
  const fn = (...given) => {
    let opts = {};
    const last = given[given.length - 1];
    if (given.length && isDict(last) && Object.keys(last).length && Object.keys(last).every((k) => names.includes(k))) {
      opts = last;
      given = given.slice(0, -1);
    }
    if (given.length > names.length) {
      throw new TypeError(`${impl.name}() takes at most ${names.length} positional arguments (${given.length} given)`);
    }
    return impl(...names.map((k, i) => (i < given.length ? given[i] : has(opts, k) ? opts[k] : undefined)));
  };
  Object.defineProperty(fn, 'name', { value: impl.name });
  return fn;
}

/* --- Files, as Python's open() and json read them ---------------------------------------------------------------- */

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* open(path, encoding="utf-8").read(): strict UTF-8 with its BOM kept, "\r\n" and "\r" read as "\n". */
function readText(p) {
  let text;
  const raw = fs.readFileSync(p);
  try { text = UTF8.decode(raw); } catch (_) { throw pyError('UnicodeDecodeError', "'utf-8' codec can't decode the bytes"); }
  return text.replace(/\r\n?/g, '\n');
}

const WS = /[ \t\n\r]*/y;
const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const PLAIN = /[^"\\\x00-\x1f]*/y;
const HEX4 = /^[0-9A-Fa-f]{4}$/;
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
/* json gives one NaN object, and its infinities, for every one it reads. */
const NAN = py_float(NaN);
const POS_INF = py_float(Infinity);
const NEG_INF = py_float(-Infinity);
const CONSTANTS = [['null', null], ['true', true], ['false', false], ['NaN', NAN], ['Infinity', POS_INF],
  ['-Infinity', NEG_INF]];

/* json.loads(s): the document `s` holds, or a JSONDecodeError where Python's decoder refuses it. A number with a fraction
   or an exponent comes back as PyFloat, a whole one as a number, or as a BigInt past 2**53 so that str() of it keeps
   every digit. */
function loads(s) {
  if (typeof s !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${typeName(s)}`);
  const refuse = (what) => { throw pyError('JSONDecodeError', what); };
  if (s.startsWith('\ufeff')) refuse('Unexpected UTF-8 BOM (decode using utf-8-sig)');
  let i = 0;
  const skip = () => { WS.lastIndex = i; WS.exec(s); i = WS.lastIndex; };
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
        put(o, k, value());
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
    for (const [word, got] of CONSTANTS) if (s.startsWith(word, i)) { i += word.length; return got; }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(s);
    if (!m) refuse('Expecting value');
    i = NUMBER.lastIndex;
    if (m[1] === undefined && m[2] === undefined) {
      const n = Number(m[0]);
      if (!Number.isSafeInteger(n)) return BigInt(m[0]);
      return n === 0 ? 0 : n;
    }
    return py_float(Number(m[0]));
  };
  skip();
  const got = value();
  skip();
  if (i !== s.length) refuse('Extra data');
  return got;
}

/* json.dumps(v) for what loads() gave: json_dumps, with a BigInt written as its digits. */
function dumps(v) {
  if (typeof v === 'bigint') return String(v);
  if (Array.isArray(v)) return v.length ? `[${v.map(dumps).join(', ')}]` : '[]';
  if (isDict(v)) {
    const keys = Object.keys(v);
    return keys.length ? `{${keys.map((k) => `${json_dumps(k)}: ${dumps(v[k])}`).join(', ')}}` : '{}';
  }
  return json_dumps(v);
}

/* --- The checksum of what was shown ------------------------------------------------------------------------------ */

/* The CRC-32 table for zlib's polynomial, for a Node older than zlib.crc32 (22.2 and 20.15). */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/* zlib.crc32(bytes) & 0xffffffff. Looked up on each call, so a Node without zlib.crc32 takes the table. */
function crc32(bytes) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(bytes) >>> 0;
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* s.encode("utf-8"), which refuses a surrogate standing alone where Buffer.from would write U+FFFD. */
function utf8(s) {
  const lone = /\p{Cs}/u.exec(s);
  if (lone) {
    const at = cpLength(s.slice(0, lone.index));
    throw pyError('UnicodeEncodeError', `'utf-8' codec can't encode character '\\u${lone[0].charCodeAt(0).toString(16)}' `
      + `in position ${at}: surrogates not allowed`);
  }
  return Buffer.from(s, 'utf8');
}

/* --- The hook ---------------------------------------------------------------------------------------------------- */

const GLYPH = { discussing: '?', todo: 'o', doing: '>', waiting: '~', parked: '=', done: '+', dropped: 'x' };
const LEGEND = '> doing, ? discussing, o todo, ~ waiting, = parked';
// Row cap for the injected block. Top-level rows are always drawn; only the rows under them are cut (see rows).
const MAX_ROWS = 40;
// The longest the injected text may be, brief included.
const MAX_CHARS = 6000;
const TITLE_CHARS = 80;
const NOTED_CHARS = 200;
// A row's line cuts the title of the conversation or row it waits for to this many characters.
const AWAITED_CHARS = 60;
// The two states a row is meant to leave soon, so how long one has been in either is worth saying: a row `doing` for
// three days is not being done, and nothing else on the row shows that.
const TIMED = ['doing', 'waiting'];
const TITLE_HINT = 'Rename this conversation with the retitle skill when its title is still a placeholder and the task is now '
  + 'clear, or when the conversation has moved on to other work. Name the task as a whole. A title the user set '
  + 'stays until they ask for another; suggest a new one in your reply instead.';

/* GLYPH.get(state, "o"). */
function glyph(state) {
  const key = hashKey(state);
  return key.startsWith('s') && Object.prototype.hasOwnProperty.call(GLYPH, state) ? GLYPH[state] : 'o';
}

/* node.get("state", "todo"). */
const stateOf = (node) => get(node, 'state', 'todo');

/* steward_table beside this file, or null when the plugin does not ship it. */
function stewardTable() {
  try {
    return require('./steward_table');
  } catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND' && String(e.message).includes('steward_table')) return null;
    throw e;
  }
}

/* Whether a lead supervisor manages this conversation: by the supervisors' table where the plugin has steward_table.js,
   otherwise by the <session id>.steward.json an extension keeps beside the plan (the chat pages write one for an
   OpenCode conversation, naming the lead). The table is in Agent Tower's supervisors folder; another agent's plugin,
   which has steward_table.js for its supervisor tools, reads it under its own key and then the .steward.json. False
   when neither names a lead or neither can be read. */
function managed(path, payload) {
  const plan_agent = require('./plan_agent');
  const session = pyStr(truthy(get(payload, 'session_id')) ? payload.session_id : '');
  const steward_table = stewardTable();
  try {
    if (steward_table !== null && plan_agent.SOURCE_ID === steward_table.CLAUDE) {
      const key = steward_table.managed_id(session);
      const table = steward_table.read(steward_table.supervisors_dir(nodePath.dirname(path)));
      return truthy(key) && truthy(steward_table.stewards_of(table, key));
    }
    if (steward_table !== null) {
      const key = steward_table.managed_id(`${pyStr(plan_agent.SOURCE_ID)}:${session}`);
      if (truthy(key) && truthy(steward_table.stewards_of(steward_table.read(steward_table.supervisors_dir()), key))) {
        return true;
      }
    }
  } catch (_) {
    return false;
  }
  try {
    const got = loads(readText(`${cpHead(path, -'.json'.length)}.steward.json`));
    const lead = get(got, 'lead');
    return isDict(lead) && ['sourceId', 'sessionId'].every((k) => typeof get(lead, k) === 'string' && truthy(lead[k]));
  } catch (_) {
    return false;
  }
}

/* Whether this injection reminds the conversation of its title (TITLE_HINT): never for an agent that cannot rename its
   conversations (plan_agent.RENAMES false), which has no retitle skill for the reminder to name. */
function title_due(path, payload, nodes, last, compacted, now) {
  const plan_agent = require('./plan_agent');
  if (!truthy('RENAMES' in plan_agent ? plan_agent.RENAMES : true)) return false;
  const afterCompaction = truthy(compacted) && !pyEq(get(last, 'compacted'), compacted);
  const tops = get(last, 'tops');
  let grew = (typeof tops === 'bigint' || Number.isInteger(tops)) && nodes.length > tops;
  if (grew && !afterCompaction) {
    const record = read_title(path);
    grew = !truthy(record) || !truthy(record.at) || num(now) * 1000 - num(record.at) >= TITLE_EVERY * 1000;
  }
  return (afterCompaction || grew) && !managed(path, payload);
}

function age(seconds) {
  const s = numeric(seconds);
  if (s === undefined) throw new TypeError(`'<' not supported between instances of '${typeName(seconds)}' and 'int'`);
  if (s < 3600) return `${pyD(Math.max(1, Math.floor(s / 60)))}m`;
  if (s < 48 * 3600) return `${pyD(Math.floor(s / 3600))}h`;
  return `${pyD(Math.floor(s / 86400))}d`;
}

/* A row is drawn if it has a title and it or a descendant is open; a closed parent of open work is kept as its
   context. */
function shown(node) {
  return isDict(node) && Boolean(strip(pyStr(get(node, 'title', ''))))
    && (among(stateOf(node), OPEN_STATES) || any_open(children(node)));
}

/* How many open rows drawing `node` would show, itself included. */
function open_below(node) {
  if (!shown(node)) return 0;
  return Number(among(stateOf(node), OPEN_STATES)) + children(node).reduce((n, k) => n + open_below(k), 0);
}

/* The number of the `i`th row (from 0) under the row numbered `prefix`. */
const rowNumber = (prefix, i) => `${truthy(prefix) ? `${prefix}.` : ''}${i + 1}`;

/* The rows in reverse order, each with its number.

   Reversed like the tree view, numbered by file position: rows are only appended, so the end of the file is the current
   work, and when rows have to be cut the oldest go first. */
function numbered(nodes, prefix) {
  return listed(nodes).map((node, i) => [rowNumber(prefix, i), node]).reverse();
}

function one_line(text) {
  return split(pyStr(text)).join(' ');
}

function cut(text, limit) {
  return cpLength(text) <= limit ? text : `${cpHead(text, limit - 1)}\u2026`;
}

/* Whether a row puts a question to the user. */
function asks(node) {
  return get(node, 'waitingOn') === 'user' && Boolean(strip(pyStr(get(node, 'question', ''))));
}

function target(node, index) {
  const got = get(node, 'state') === 'waiting' ? awaits_of(node) : null;
  if (!truthy(got)) return '';
  const [kind, value, title] = got;
  if (kind === 'session') {
    return truthy(title) ? `awaits "${cut(one_line(title), AWAITED_CHARS)}" (${pyStr(value)})` : `awaits ${pyStr(value)}`;
  }
  const row = get(index, value);
  return truthy(row) ? `awaits row ${pyStr(value)} "${cut(one_line(get(row, 'title', '')), AWAITED_CHARS)}"`
    : `awaits row ${pyStr(value)}`;
}

/* Every row of the plan by its number, closed ones and placeholders included. */
const index_of = kw(['nodes', 'prefix', 'out'], function index_of(nodes, prefix = '', out = null) {
  out = out === null || out === undefined ? {} : out;
  for (const [n, node] of numbered(nodes, prefix)) {
    if (isDict(node)) {
      put(out, n, node);
      index_of(children(node), n, out);
    }
  }
  return out;
});

/* [number, number of the row it waits for, that row's state or ""] for each open `waiting` row whose `awaits` names a
   row of this plan that is closed or not there. */
const freed = kw(['nodes', 'index', 'prefix'], function freed(nodes, index, prefix = '') {
  const out = [];
  listed(nodes).forEach((node, i) => {
    if (!isDict(node)) return;
    const n = rowNumber(prefix, i);
    const got = get(node, 'state') === 'waiting' ? awaits_of(node) : null;
    if (truthy(got) && got[0] === 'row') {
      const row = get(index, got[1]);
      const state = truthy(row) ? stateOf(row) : '';
      if (!truthy(row) || among(state, CLOSED_STATES)) out.push([n, got[1], state]);
    }
    out.push(...freed(children(node), index, n));
  });
  return out;
});

/* The sentence about the rows freed() found, or "". */
function freed_line(items) {
  if (!truthy(items)) return '';
  const said = items.slice(0, 8).map(([n, row, state]) => `row ${pyStr(n)} waits for row ${pyStr(row)}, which `
    + `${truthy(state) ? `is ${pyStr(state)} now` : 'this plan does not have'}`).join('; ');
  const one = items.length === 1;
  return `${said[0].toUpperCase()}${said.slice(1)}: carry on with ${one ? 'it' : 'them'}, or give ${one ? 'it' : 'each'} `
    + 'what it waits on now.';
}

/* A row as one line. When `now` is null the time in the state is left out, which is how two injections are compared.
   `index` is index_of() for the plan, for the title of a row this one waits for. */
const line = kw(['node', 'num', 'depth', 'now', 'index'], function line(node, n, depth, now, index = null) {
  const state = stateOf(node);
  const title = one_line(get(node, 'title', ''));
  // The dot is only in what is drawn; `num` stays bare because children are numbered from it.
  const lead = `${'  '.repeat(Math.max(0, num(depth)))}${glyph(state)} ${pyStr(n)}. `;
  const aimed = target(node, truthy(index) ? index : {});
  if (state !== 'doing' && !asks(node) && !aimed) return lead + cut(title, TITLE_CHARS);
  const note = one_line(get(node, 'note', ''));
  let said = pyStr(state);
  const on = get(node, 'waitingOn');
  if (among(on, WAITING_ON)) said += ` on ${on}`;
  if (among(state, TIMED) && now !== null && now !== undefined) {
    const since = epoch(get(node, 'since'));
    if (since !== null && since !== undefined && num(now) >= since) said += ` for ${age(pyInt(num(now) - since))}`;
  }
  const asked = on === 'user' ? one_line(get(node, 'question', '')) : '';
  return lead + cut(`${cut(title, TITLE_CHARS)}   [${said}${asked ? ` · asks: ${asked}` : ''}${aimed ? ` · ${aimed}` : ''}`
    + `${note ? ` · ${note}` : ''}]`, NOTED_CHARS);
});

/* The numbers of the `waiting` rows that do not say who they wait on. */
const unsaid = kw(['nodes', 'prefix'], function unsaid(nodes, prefix = '') {
  const out = [];
  listed(nodes).forEach((node, i) => {
    if (!isDict(node)) return;
    const n = rowNumber(prefix, i);
    if (get(node, 'state') === 'waiting' && !among(get(node, 'waitingOn'), WAITING_ON)) out.push(n);
    out.push(...unsaid(children(node), n));
  });
  return out;
});

/* The open rows as [line, the same line without how long the row has been in its state, whether the row is open], each
   numbered by where it sits in the file, and how many open rows did not fit.

   The number is what a person says to point at a row, so it comes from the file rather than from what is on screen:
   closed rows are skipped when drawing but still counted, or finishing one would renumber everything after it and a
   number quoted yesterday would mean a different row today. The same numbers appear in the tree view, computed the same
   way, because two places disagreeing about which row is 3 would be worse than neither showing a number.

   Every top-level row is drawn, and the rows under them share what is left of `limit`, newest first. Cutting depth
   first would let the newest row's subtree take every line and hide the other open work at the top, with nothing to
   show it was there. */
const rows = kw(['nodes', 'now', 'limit', 'index'], function rows(nodes, now, limit = MAX_ROWS, index = null) {
  index = index === null || index === undefined ? index_of(nodes) : index;
  const top = numbered(nodes, '').filter(([, node]) => shown(node));
  const room = [Math.max(0, limit - top.length)];
  const out = [];
  const left = [0];
  for (const [n, node] of top) {
    out.push(entry(node, n, 0, now, index));
    below(children(node), 1, out, now, n, room, left, index);
  }
  return [out, left[0]];
});

const entry = kw(['node', 'num', 'depth', 'now', 'index'], function entry(node, n, depth, now, index = null) {
  return [line(node, n, depth, now, index), line(node, n, depth, null, index), among(stateOf(node), OPEN_STATES)];
});

const below = kw(['nodes', 'depth', 'out', 'now', 'prefix', 'room', 'left', 'index'],
  function below(nodes, depth, out, now, prefix, room, left, index = null) {
    for (const [n, node] of numbered(nodes, prefix)) {
      if (!shown(node)) continue;
      if (room[0] <= 0) {
        left[0] += open_below(node);
        continue;
      }
      room[0] -= 1;
      out.push(entry(node, n, depth, now, index));
      below(children(node), depth + 1, out, now, n, room, left, index);
    }
  });

function any_open(nodes) {
  return listed(nodes).some((n) => isDict(n) && (among(stateOf(n), OPEN_STATES) || any_open(children(n))));
}

/* The rows of each state, counted into `tally`: hash key -> [the first key Python kept, its count]. */
function tallyInto(nodes, tally) {
  for (const node of listed(nodes)) {
    if (!isDict(node)) continue;
    const state = stateOf(node);
    const key = hashKey(state);
    const got = tally.get(key);
    if (got) got[1] += 1;
    else tally.set(key, [state, 1]);
    tallyInto(children(node), tally);
  }
}

/* The rows of each state as {str(state): count}. `acc` is a count to add to, as Python's acc. */
const counts = kw(['nodes', 'acc'], function counts(nodes, acc = null) {
  const tally = new Map();
  if (acc !== null && acc !== undefined) for (const k of Object.keys(acc)) tally.set(hashKey(k), [k, acc[k]]);
  tallyInto(nodes, tally);
  const out = {};
  for (const [state, n] of tally.values()) put(out, pyStr(state), n);
  return out;
});

/* The brief as last written and the age of each part, so the agent updates it rather than starting over. Empty when
   there is no brief. */
function brief_lines(plan, now) {
  const brief = brief_of(plan);
  const ago = (at) => (at !== null && at !== undefined && num(now) >= at ? ` ${age(pyInt(num(now) - at))} ago` : '');
  const out = [];
  if (brief.summary) out.push(`  Summary, written${ago(brief.summaryAt)}: ${split(brief.summary).join(' ')}`);
  if (truthy(brief.status)) {
    out.push(`  Status, written${ago(brief.statusAt)}: ${STATUS_PARTS.filter((part) => has(brief.status, part))
      .map((part) => `${part}: ${brief.status[part]}`).join(' · ')}`);
  }
  if (!out.length) return [];
  return ['', 'Your brief of this conversation, which the Conversations panel shows when its row is clicked:', ...out];
}

function read_side_text(path, suffix) {
  try {
    return strip(readText(side_file(path, suffix)));
  } catch (_) {
    return '';
  }
}

function read_side_json(path, suffix) {
  let value;
  try {
    value = loads(read_side_text(path, suffix));
  } catch (_) {
    return {};
  }
  return isDict(value) ? value : {};
}

/* The injected text when rows are shown: the whole explanation when `whole`, else a short head. `hint` goes at the end,
   within MAX_CHARS like the rest; `loose` is freed_line() for the plan. */
const block = kw(['plan', 'nodes', 'path', 'head', 'missing', 'out', 'left', 'now', 'whole', 'with_brief', 'hint', 'loose'],
  function block(plan, nodes, path, head, missing, out, left, now, whole, with_brief, hint = '', loose = '') {
    const command = row_command(path);
    const doing = any_in(nodes, 'doing');
    // What is said about `doing` is here rather than only in the skill because here is the one moment that comes BEFORE
    // the work, and the skill is rarely loaded at all. A row marked as the work starts shows up in the tree while the
    // turn runs, which is the whole point of the state.
    //
    // The line after it changes with the plan rather than being the same every turn: a sentence repeated word for word
    // on every turn is the one most easily read past, and "nothing is doing" is a fact about this turn that the model can
    // check against what it is about to do.
    const leftDoing = 'A row that is `doing` now was left that way by an earlier turn: unless this turn carries on with it, or '
      + 'an agent you started is still working on it, move it on.';
    const said = truthy(head) ? pyStr(head) : 'nothing open';
    let lines;
    if (truthy(whole)) {
      lines = [
        `This conversation's work plan (${said}). Only open rows are shown; the file is ${pyStr(path)}.`,
        'A child is something that has to be finished before its parent can be. Each row starts with its state: '
          + `${LEGEND}; a closed row (+ done, x dropped) is shown only above open rows under it. Only \`doing\` rows and `
          + 'questions to the user carry their notes here.',
        'Set a row to `doing` as you start on it, not afterwards. Work the user asks for in this message goes in as '
          + '`doing` as soon as you start on it, and so does a request to look into something. When you stop working on a '
          + 'row, move it on: `done` if it is finished, `waiting` if it now waits on someone else. A `waiting` row says who '
          + `with ${WAITING_ON_WORD} (user, build, someone, session, other), and one waiting on the user carries `
          + `${QUESTION_WORD}: the one sentence they have to answer, answerable without reading the conversation. A `
          + `\`discussing\` row you have put to the user for a decision can say ${WAITING_ON_WORD} user with its question `
          + 'too. When you know which conversation a row waits for, or which other row of this plan, name it with '
          + `${AWAITS_WORD}.`,
        doing ? leftDoing : 'Nothing is `doing` right now.',
        ...row_help(path, command, launcher_quoted()),
      ];
    } else {
      lines = [`This conversation's work plan (${said}), changed since it was last shown; the file is ${pyStr(path)}. Rows `
        + `start with their state (${LEGEND}). Set a row to \`doing\` as you start on it, and move it on when it is done `
        + `or waits on someone: ${row_gist(path, command)}.`];
      if (doing) lines.push(leftDoing);
    }
    if (truthy(with_brief)) lines.push(status_ahead(path, whole));
    if (truthy(missing)) {
      const one = missing.length === 1;
      lines.push(`${missing.length} waiting row${one ? '' : 's'} ${one ? 'does' : 'do'} not say who ${one ? 'it waits' : 'they wait'} `
        + `for (row${one ? '' : 's'} ${missing.slice(0, 12).map(pyStr).join(', ')}). Give each one ${WAITING_ON_WORD} when `
        + 'you next touch it.');
    }
    if (truthy(loose)) lines.push(loose);
    const tail = [...(truthy(with_brief) ? brief_lines(plan, now) : []), ...(truthy(hint) ? ['', hint] : [])];
    return fit([...lines, ''], out, left, tail);
  });

/* `head`, as many of the row lines in `out` as fit within MAX_CHARS, a line on the open rows left out, and `tail`. */
function fit(head, out, left, tail) {
  const more = (k) => `... ${pyD(k)} more open row${k === 1 ? '' : 's'}, see the file`;
  let room = MAX_CHARS - cpLength([...head, ...tail].join('\n')) - cpLength(more(out.length + left)) - 2;
  const kept = [];
  for (const [shownLine] of out) {
    if (room - cpLength(shownLine) - 1 < 0) break;
    room -= cpLength(shownLine) + 1;
    kept.push(shownLine);
  }
  left += out.slice(kept.length).filter(([, , isOpen]) => truthy(isOpen)).length;
  return [...head, ...kept, ...(left ? [more(left)] : []), ...tail].join('\n');
}

const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  stdin: () => fs.readFileSync(0, 'utf8'),
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  const limits = settings();
  if (!isDict(payload) || !truthy(limits.enabled)) return 0;
  const path = plan_file(payload);
  if (!truthy(path)) return 0;
  let plan;
  try {
    plan = loads(readText(path));
  } catch (_) {
    // Absent is ordinary; half-written is transient and fixes itself on the next turn. Neither is worth saying.
    return 0;
  }
  if (!isDict(plan)) return 0;
  const now = Date.now() / 1000;
  const prompt = get(payload, TURN_FIELD);
  if (typeof prompt === 'string' && prompt) {
    const said = get(payload, 'prompt');
    write_turn(path, { prompt, began: py_float(now), changes: 0, reminded: false, notice: steward_notice(said),
      peer: peer_message(said) });
  }
  const nodes = listed(get(plan, 'nodes'));
  const index = index_of(nodes);
  const [out, left] = rows(nodes, now, MAX_ROWS, index);
  if (!out.length) return 0;
  const n = counts(nodes);
  const count = (s) => (has(n, s) ? n[s] : 0);
  let head = OPEN_STATES.filter((s) => truthy(count(s))).map((s) => `${pyD(n[s])} ${s}`).join(' · ');
  const closed = count('done') + count('dropped');
  if (closed) head += ` · ${pyD(closed)} closed`;
  const missing = unsaid(nodes);
  const loose = freed_line(freed(nodes, index));
  // Only compared with the last one, so a checksum is enough.
  const digest = crc32(utf8([head, missing.join(','), pyStr(left), loose, ...out.map((o) => o[1])].join('\n')))
    .toString(16).padStart(8, '0');
  const last = read_side_json(path, INJECTED_SUFFIX);
  const compacted = read_side_text(path, COMPACTED_SUFFIX);
  const whole = !truthy(last) || (Boolean(compacted) && !pyEq(get(last, 'compacted'), compacted));
  const hint = title_due(path, payload, nodes, last, compacted, now) ? TITLE_HINT : '';
  let text;
  if (!whole && pyEq(get(last, 'digest'), digest)) {
    text = `This conversation's work plan has not changed since it was last shown: ${pyD(count('doing'))} doing, `
      + `${pyD(count('waiting'))} waiting, ${pyD(OPEN_STATES.reduce((k, s) => k + count(s), 0))} open in all; the file is `
      + `${pyStr(path)}. Set a row to \`doing\` as you start on it.`;
    if (loose) text += ` ${loose}`;
    if (truthy(limits.brief)) text += ` ${status_ahead(path, false)}`;
    if (hint) text += ` ${hint}`;
  } else {
    text = block(plan, nodes, path, head, missing, out, left, now, whole, limits.brief, hint, loose);
  }
  const shownNow = { digest, compacted: whole ? compacted : get(last, 'compacted', ''), tops: nodes.length };
  // Each write is an event for every window watching the plan folder.
  if (!pyEq(shownNow, last)) write_quietly(side_file(path, INJECTED_SUFFIX), dumps(shownNow));
  io.out(`${dumps({ hookSpecificOutput: {
    hookEventName: get(payload, 'hook_event_name', 'UserPromptSubmit'),
    additionalContext: text,
  } })}\n`);
  return 0;
}

module.exports = {
  GLYPH, LEGEND, MAX_ROWS, MAX_CHARS, TITLE_CHARS, NOTED_CHARS, AWAITED_CHARS, TIMED, TITLE_HINT,
  managed, title_due, age, shown, open_below, numbered, one_line, cut, asks, target, index_of, freed, freed_line, line,
  unsaid, rows, entry, below, any_open, counts, brief_lines, read_side_text, read_side_json, block, fit, main,
};

if (require.main === module) run_cli(main);
