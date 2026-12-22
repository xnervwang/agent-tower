// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/steward-send-guard.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * PreToolUse hook on SendMessage: refuses a steward's message to a conversation that another steward leads, or that
 * has no lead, and any message between two Claude Code conversations that have sent each other as many in the last ten
 * minutes as Agent Tower allows. steward-relay.js is refused at the window for the same reason; SendMessage reaches the
 * other session directly, so it is refused here, before the call.
 *
 * SendMessage takes as its recipient the name of a running Claude Code session, with " [ref]" after it when two share
 * the name, "uds:" and the session's messaging socket, or a session id. Each running session keeps a record in
 * ~/.claude/sessions/<pid>.json with its "name", "sessionId" and "messagingSocketPath". The steward rule denies a call only
 * when this conversation is a steward and every live session the recipient names is on some steward's list
 * (steward_table.js) and is not led by this steward. Any other recipient is let through: a subagent, a teammate, "main",
 * a session on another machine, a name that no record has, or a name two sessions share when not both are managed. So is
 * any call from a conversation that is not a steward.
 *
 * The limit applies to every call that names exactly one other session, a live one by its name or socket or any one by its
 * session id: the pair's messages in Agent Tower's messages/pairs.json (messaging.count_message), the same record Agent
 * Tower keeps for its own channel. A call over the limit is denied, with how long until the two can message each other
 * again, and the first such call in ten minutes is recorded for Agent Tower to tell the lead supervisor of either; any other
 * call is counted.
 *
 * A session record is read as Python's json.load() reads it: a number written with a fraction or an exponent is a float
 * (pycompat.PyFloat), NaN and Infinity are read, and a file that is not UTF-8 or starts with a byte order mark does not
 * parse. The sessions folder's names come in the order the system lists them, as os.listdir() gives them. A value that
 * is not a string becomes the text Python's str() makes of it, and names are compared as str.split(), " ".join() and
 * str.casefold() leave them.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const P = require('./pycompat');
const { data_dir, read_payload, py_compile } = require('./plan_common');
const { alive, claude_record_elsewhere } = require('./proc_alive');
const steward_table = require('./steward_table');

const CLAUDE = steward_table.CLAUDE;

// A name two sessions share, followed by the " [ref]" that SendMessage adds to tell them apart. Compiled with Python's
// meaning of ., \S, \s and $.
const REF = py_compile(String.raw`^(.*\S)\s*\[[0-9a-f]{6,12}\]$`);

/* ── Python's semantics for the values read from files ── */

/* The errors Python raises for what does not decode or parse, which the reads below catch together with OSError. */
class ValueError extends Error {
  constructor(message) { super(message); this.name = 'ValueError'; }
}
class JSONDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'JSONDecodeError'; }
}
class UnicodeDecodeError extends ValueError {
  constructor(message) { super(message); this.name = 'UnicodeDecodeError'; }
}

/* An error from fs, which carries the system call: Python's OSError. */
const os_error = (e) => !!e && typeof e.syscall === 'string';
/* A path with a NUL in it is Python's ValueError ("embedded null byte"). */
const value_error = (e) => e instanceof ValueError || (!!e && e.code === 'ERR_INVALID_ARG_VALUE');

const isPyFloat = (v) => v instanceof P.PyFloat;
/* isinstance(v, dict) for a value read from JSON. */
const is_dict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !isPyFloat(v) && !(v instanceof RegExp);
/* isinstance(v, int) for a value read from JSON: a bool is an int, a number read with a fraction or an exponent is a
   PyFloat, and a whole number too long for a double (Infinity here) is still an int. */
const is_int = (v) => typeof v === 'boolean' || (typeof v === 'number' && (Number.isInteger(v) || Math.abs(v) === Infinity));

const own = Object.prototype.hasOwnProperty;
/* d.get(k, fallback). */
const get = (d, k, fallback = null) => (d !== null && typeof d === 'object' && typeof k === 'string' && own.call(d, k) ? d[k] : fallback);
/* `k in table` for a steward_table.Table, whose leads, tickets and version are kept off its keys, or for a dict. */
const in_table = (table, k) => typeof k === 'string' && table !== null && typeof table === 'object'
  && Object.prototype.propertyIsEnumerable.call(table, k);

/* bool(v). */
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (v === true) return true;
  if (typeof v === 'number') return v !== 0;
  if (isPyFloat(v)) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

const hex = (n, width) => n.toString(16).padStart(width, '0');
// Characters str.isprintable() leaves out, the space aside (Py_UNICODE_ISPRINTABLE).
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
/* repr() of a str. */
function repr_str(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${hex(c, 2)}`;
    else if (c < 0x7f || !UNPRINTABLE.test(ch)) out += ch;
    else if (c <= 0xff) out += `\\x${hex(c, 2)}`;
    else if (c <= 0xffff) out += `\\u${hex(c, 4)}`;
    else out += `\\U${hex(c, 8)}`;
  }
  return out + quote;
}
/* repr() of a float. */
function float_repr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  if (Object.is(n, -0)) return '-0.0';
  return P.json_dumps(P.py_float(n));
}
/* repr() of a value read from JSON. A number that is not a PyFloat is an int unless it has a fraction. */
function py_repr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(v).toString() : float_repr(v);
  if (isPyFloat(v)) return float_repr(v.value);
  if (typeof v === 'string') return repr_str(v);
  if (Array.isArray(v)) return `[${v.map(py_repr).join(', ')}]`;
  return `{${Object.keys(v).map((k) => `${repr_str(k)}: ${py_repr(v[k])}`).join(', ')}}`;
}
/* str(v). */
const py_str = (v) => (typeof v === 'string' ? v : py_repr(v));

// The characters str.isspace() takes as whitespace, which str.split() and str.strip() split on and strip.
const SPACE = '\t\n\x0b\x0c\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000';
const SPACES = new RegExp(`[${SPACE}]+`, 'u');
const EDGES = new RegExp(`^[${SPACE}]+|[${SPACE}]+$`, 'gu');
/* s.split(). */
const py_split = (s) => s.split(SPACES).filter((w) => w !== '');
/* s.strip(). */
const py_strip = (s) => s.replace(EDGES, '');
// The characters str.isdigit() takes as digits besides the decimal ones: those of Numeric_Type=Digit.
const DIGIT_TYPE = '\u00b2\u00b3\u00b9\u1369-\u1371\u19da\u2070\u2074-\u2079\u2080-\u2089\u2460-\u2468\u2474-\u247c\u2488-\u2490'
  + '\u24ea\u24f5-\u24fd\u24ff\u2776-\u277e\u2780-\u2788\u278a-\u2792\u{10a40}-\u{10a43}\u{10e60}-\u{10e68}\u{11052}-\u{1105a}'
  + '\u{1f100}-\u{1f10a}';
const DIGITS = new RegExp(`^[\\p{Nd}${DIGIT_TYPE}]+$`, 'u');
/* s.isdigit(). */
const isdigit = (s) => DIGITS.test(s);

// Unicode's full case folding is the lower case but for the characters below, which fold further once lowered: the
// sharp s and the ligatures to their letters, the Greek symbol forms and final sigma to the plain letters, a letter with
// ypogegrammeni to the letter and iota, and the Cherokee small letters to the capitals. A character that lowers to one of
// them (capital sharp s, a Greek capital with prosgegrammeni, a Cherokee capital) folds with it.
const FOLD = new Map(Object.entries({
  '\u00b5': '\u03bc', '\u00df': 'ss', '\u0149': '\u02bcn', '\u017f': 's', '\u01f0': 'j\u030c', '\u0345': '\u03b9',
  '\u0390': '\u03b9\u0308\u0301', '\u03b0': '\u03c5\u0308\u0301', '\u03c2': '\u03c3', '\u03d0': '\u03b2',
  '\u03d1': '\u03b8', '\u03d5': '\u03c6', '\u03d6': '\u03c0', '\u03f0': '\u03ba', '\u03f1': '\u03c1',
  '\u03f5': '\u03b5', '\u0587': '\u0565\u0582', '\u1c80': '\u0432', '\u1c81': '\u0434', '\u1c82': '\u043e',
  '\u1c83': '\u0441', '\u1c84': '\u0442', '\u1c85': '\u0442', '\u1c86': '\u044a', '\u1c87': '\u0463',
  '\u1c88': '\ua64b', '\u1e96': 'h\u0331', '\u1e97': 't\u0308', '\u1e98': 'w\u030a', '\u1e99': 'y\u030a',
  '\u1e9a': 'a\u02be', '\u1e9b': '\u1e61', '\u1f50': '\u03c5\u0313', '\u1f52': '\u03c5\u0313\u0300',
  '\u1f54': '\u03c5\u0313\u0301', '\u1f56': '\u03c5\u0313\u0342', '\u1fb2': '\u1f70\u03b9', '\u1fb3': '\u03b1\u03b9',
  '\u1fb4': '\u03ac\u03b9', '\u1fb6': '\u03b1\u0342', '\u1fb7': '\u03b1\u0342\u03b9', '\u1fbe': '\u03b9',
  '\u1fc2': '\u1f74\u03b9', '\u1fc3': '\u03b7\u03b9', '\u1fc4': '\u03ae\u03b9', '\u1fc6': '\u03b7\u0342',
  '\u1fc7': '\u03b7\u0342\u03b9', '\u1fd2': '\u03b9\u0308\u0300', '\u1fd3': '\u03b9\u0308\u0301',
  '\u1fd6': '\u03b9\u0342', '\u1fd7': '\u03b9\u0308\u0342', '\u1fe2': '\u03c5\u0308\u0300',
  '\u1fe3': '\u03c5\u0308\u0301', '\u1fe4': '\u03c1\u0313', '\u1fe6': '\u03c5\u0342', '\u1fe7': '\u03c5\u0308\u0342',
  '\u1ff2': '\u1f7c\u03b9', '\u1ff3': '\u03c9\u03b9', '\u1ff4': '\u03ce\u03b9', '\u1ff6': '\u03c9\u0342',
  '\u1ff7': '\u03c9\u0342\u03b9', '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl',
  '\ufb05': 'st', '\ufb06': 'st', '\ufb13': '\u0574\u0576', '\ufb14': '\u0574\u0565', '\ufb15': '\u0574\u056b',
  '\ufb16': '\u057e\u0576', '\ufb17': '\u0574\u056d',
}));
for (let i = 0; i < 0x50; i += 1) FOLD.set(String.fromCodePoint(0xab70 + i), String.fromCodePoint(0x13a0 + i));
for (let i = 0; i < 6; i += 1) FOLD.set(String.fromCodePoint(0x13f8 + i), String.fromCodePoint(0x13f0 + i));
for (const [from, to] of [[0x1f80, 0x1f00], [0x1f90, 0x1f20], [0x1fa0, 0x1f60]]) {
  for (let i = 0; i < 8; i += 1) FOLD.set(String.fromCodePoint(from + i), String.fromCodePoint(to + i, 0x3b9));
}
/* s.casefold(). */
function casefold(s) {
  let out = '';
  for (const ch of s.toLowerCase()) {
    const f = FOLD.get(ch);
    out += f === undefined ? ch : f;
  }
  return out;
}

/* `bytes` decoded as UTF-8 strictly, a byte order mark kept as a character. */
function decode(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (_) {
    throw new UnicodeDecodeError("'utf-8' codec can't decode the bytes read");
  }
}

const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const ESCAPES = new Map([['"', '"'], ['\\', '\\'], ['/', '/'], ['b', '\b'], ['f', '\f'], ['n', '\n'], ['r', '\r'], ['t', '\t']]);
const CONSTANTS = [['null', null], ['true', true], ['false', false]];
const FLOATS = [['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity]];
/* json.loads(text): what it reads and what it refuses (a byte order mark at the start among them). */
function loads(text) {
  const s = String(text);
  const n = s.length;
  let i = 0;
  const fail = (what) => { throw new JSONDecodeError(`${what}: char ${i}`); };
  if (s.startsWith('\ufeff')) fail('Unexpected UTF-8 BOM (decode using utf-8-sig)');
  const space = () => {
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c !== 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) break;
      i += 1;
    }
  };
  const string = () => {
    i += 1;
    let out = '';
    let start = i;
    for (;;) {
      if (i >= n) fail('Unterminated string');
      const c = s.charCodeAt(i);
      if (c === 0x22) {
        out += s.slice(start, i);
        i += 1;
        return out;
      }
      if (c < 0x20) fail('Invalid control character');
      if (c === 0x5c) {
        out += s.slice(start, i);
        const e = s[i + 1];
        if (e === undefined) fail('Unterminated string');
        if (ESCAPES.has(e)) {
          out += ESCAPES.get(e);
          i += 2;
        } else if (e === 'u') {
          const digits = s.slice(i + 2, i + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(digits)) fail('Invalid \\uXXXX escape');
          out += String.fromCharCode(parseInt(digits, 16));
          i += 6;
        } else fail('Invalid \\escape');
        start = i;
      } else i += 1;
    }
  };
  const value = () => {
    const c = s[i];
    if (c === '"') return string();
    if (c === '{') {
      i += 1;
      space();
      const o = {};
      if (s[i] === '}') {
        i += 1;
        return o;
      }
      for (;;) {
        if (s[i] !== '"') fail('Expecting property name enclosed in double quotes');
        const k = string();
        space();
        if (s[i] !== ':') fail("Expecting ':' delimiter");
        i += 1;
        space();
        const v = value();
        Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
        space();
        if (s[i] === '}') {
          i += 1;
          return o;
        }
        if (s[i] !== ',') fail("Expecting ',' delimiter");
        i += 1;
        space();
      }
    }
    if (c === '[') {
      i += 1;
      space();
      const a = [];
      if (s[i] === ']') {
        i += 1;
        return a;
      }
      for (;;) {
        a.push(value());
        space();
        if (s[i] === ']') {
          i += 1;
          return a;
        }
        if (s[i] !== ',') fail("Expecting ',' delimiter");
        i += 1;
        space();
      }
    }
    for (const [word, v] of CONSTANTS) {
      if (s.startsWith(word, i)) {
        i += word.length;
        return v;
      }
    }
    for (const [word, v] of FLOATS) {
      if (s.startsWith(word, i)) {
        i += word.length;
        return P.py_float(v);
      }
    }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(s);
    if (!m) fail('Expecting value');
    i += m[0].length;
    return m[1] !== undefined || m[2] !== undefined ? P.py_float(Number(m[0])) : Number(m[0]);
  };
  space();
  const got = value();
  space();
  if (i !== n) fail('Extra data');
  return got;
}
/* json.load() of the file at `file`, opened with encoding="utf-8". */
const load_file = (file) => loads(decode(fs.readFileSync(file)));

/* os.listdir(folder): the names in the order the system lists them. */
function listdir(folder) {
  const dir = fs.opendirSync(folder);
  const out = [];
  try {
    for (let e = dir.readSync(); e; e = dir.readSync()) out.push(e.name);
  } finally {
    dir.closeSync();
  }
  return out;
}

/* os.path.join(): on POSIX a part that starts with "/" starts the path again, and nothing is normalized. */
function join(first, ...rest) {
  if (process.platform === 'win32') return path.join(first, ...rest);
  let out = first;
  for (const part of rest) {
    if (part.startsWith('/')) out = part;
    else if (!out || out.endsWith('/')) out += part;
    else out += `/${part}`;
  }
  return out;
}

/* os.path.expanduser("~"): HOME as it is set, without a trailing "/", else the account's home; "/" for an empty one. */
function home() {
  if (process.platform === 'win32' || process.env.HOME === undefined) return os.homedir();
  return process.env.HOME.replace(/\/+$/, '') || '/';
}

/**
 * The values of the parameters `names` that follow a function's required ones: the arguments `given` in order, and an
 * options object given last for those passed by name (pycompat's rule for keyword arguments), else `defaults`. A last
 * argument is that object when it is a non-empty object whose keys are all among `names`.
 */
function args_of(given, names, defaults) {
  const out = { ...defaults };
  let list = given;
  const last = list[list.length - 1];
  const named = is_dict(last) && Object.keys(last).length > 0 && Object.keys(last).every((k) => names.includes(k)) ? last : null;
  if (named) list = list.slice(0, -1);
  list.forEach((v, i) => { if (i < names.length && v !== undefined) out[names[i]] = v; });
  if (named) for (const k of Object.keys(named)) if (named[k] !== undefined) out[k] = named[k];
  return out;
}

/* ── The guard ── */

function claude_dir() {
  return process.env.CLAUDE_CONFIG_DIR || join(home(), '.claude');
}

/**
 * The records of the running Claude Code sessions: [name, session id, messaging socket], the id in lower case. A record
 * another machine sharing this home folder wrote (its pidDomain) is left out: SendMessage reaches no session there, and
 * its pid cannot be checked here.
 */
function sessions() {
  const out = [];
  const folder = join(claude_dir(), 'sessions');
  let names;
  try {
    names = listdir(folder).filter((n) => n.endsWith('.json') && isdigit(n.slice(0, -5)));
  } catch (e) {
    if (os_error(e)) return out;
    throw e;
  }
  for (const name of names) {
    let rec;
    try {
      rec = load_file(join(folder, name));
    } catch (e) {
      if (os_error(e) || value_error(e)) continue;
      throw e;
    }
    if (!is_dict(rec) || !is_int(get(rec, 'pid')) || claude_record_elsewhere(get(rec, 'pidDomain')) || !alive(rec.pid)) continue;
    const sid = py_str(or(get(rec, 'sessionId'), '')).toLowerCase();
    if (P.match(steward_table.UUID, sid)) {
      out.push([py_str(or(get(rec, 'name'), '')), sid, py_str(or(get(rec, 'messagingSocketPath'), ''))]);
    }
  }
  return out;
}

/* The session ids of the live sessions that `to` names. */
function recipients(to, found) {
  to = py_strip(py_str(or(to, '')));
  if (P.match(steward_table.UUID, to.toLowerCase())) return [to.toLowerCase()];
  if (to.startsWith('uds:')) return found.filter(([, , socket]) => truthy(socket) && socket === to.slice('uds:'.length)).map(([, sid]) => sid);
  const m = P.match(REF, to);
  const want = casefold(py_split(m ? m[1] : to).join(' '));
  return found.filter(([name]) => want && casefold(py_split(name).join(' ')) === want).map(([, sid]) => sid);
}

/**
 * Why the message from `me` to `other` (Claude Code sessions) is over the limit, or "" once it is counted. `names` maps
 * a session id to its session's name, for the refusal and its record. over_limit(me, other, names, now_ms = null).
 */
function over_limit(...given) {
  const { me, other, names, now_ms } = args_of(given, ['me', 'other', 'names', 'now_ms'], { now_ms: null });
  const messaging = require('./messaging');
  const now = now_ms === null ? Date.now() : now_ms;
  const keys = [`${CLAUDE}:${py_str(me)}`, `${CLAUDE}:${py_str(other)}`];
  const [counted, n, limit, retry_at] = messaging.count_message(keys[0], keys[1], now,
    { titles: { [keys[0]]: or(get(names, me), ''), [keys[1]]: or(get(names, other), '') } });
  if (truthy(counted)) return '';
  return `Not sent: ${messaging.limit_reason(n, limit, or(get(names, other), other), retry_at - now)}.`;
}

/* Whether some steward has `key` on its list, so that a window gives it a lead. */
function listed(table, key) {
  return Object.keys(table).some((s) => steward_table.on_list(table, s, key)) && !in_table(table, key);
}

/* Why steward `me` may not send to `key` with SendMessage, or "". */
function reason(table, me, key) {
  if (!listed(table, key)) return '';
  const lead = steward_table.lead_of(table, key);
  if (lead === me) return '';
  const title = py_str(or(steward_table.title_of(table, key), key));
  let why;
  if (truthy(lead)) {
    why = `"${title}" is led by ${steward_table.name_of(table, lead)}${steward_table.on_list(table, me, key) ? '; you observe it' : ''}`;
  } else {
    why = `"${title}" has no lead supervisor now`;
  }
  return `Not sent: ${why}. A supervisor sends nothing with SendMessage to a conversation it does not lead. Read it with `
    + `steward-peek.js, and to act on it run steward-relay.js --take-lead ${py_str(key)} --ask and ask the user.`;
}

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!is_dict(payload) || get(payload, 'tool_name') !== 'SendMessage') return 0;
  const args = get(payload, 'tool_input');
  const me = py_str(or(get(payload, 'session_id'), '')).toLowerCase();
  if (!is_dict(args) || !P.match(steward_table.UUID, me)) return 0;
  const found = sessions();
  const ids = recipients(get(args, 'to'), found);
  const table = steward_table.read(steward_table.supervisors_dir(data_dir()));
  const why = in_table(table, me) ? ids.map((sid) => reason(table, me, sid)) : [];
  let denied = why.length && why.every((w) => w) ? why[0] : '';
  if (!denied && new Set(ids).size === 1 && ids[0] !== me) {
    const names = {};
    for (const [name, sid] of found) names[sid] = name;
    denied = over_limit(me, ids[0], names);
  }
  if (!denied) return 0;
  io.out(`${P.json_dumps({ hookSpecificOutput: {
    hookEventName: get(payload, 'hook_event_name', 'PreToolUse'),
    permissionDecision: 'deny',
    permissionDecisionReason: denied,
  } })}\n`);
  return 0;
}

module.exports = { CLAUDE, REF, claude_dir, sessions, recipients, over_limit, listed, reason, main };

if (require.main === module) P.run_cli(main);
