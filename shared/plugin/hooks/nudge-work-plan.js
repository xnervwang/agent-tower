// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/nudge-work-plan.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Say something when a turn did real work and left the work plan untouched.
 *
 * The skill says when to update the plan. This exists because a rule about noticing a state change is the kind that
 * fails in the moment it is needed - the same reason the injection hook exists rather than trusting the skill to be
 * loaded.
 *
 * It is deliberately hard to trigger. A reminder that fires when nothing was owed teaches the reader to skip it, and a
 * skipped reminder is worse than none: it costs attention on every turn and buys nothing on the turn that matters. So it
 * speaks only when the turn changed something, the plan is older than the turn, the turn never went to the plan at all,
 * AND this has not already been said about a plan in exactly this state.
 *
 * "Changed something" is counted as things altered, not tool calls made. That distinction is the whole difference
 * between a reminder worth reading and one worth skipping: a turn spent reading, searching and measuring makes plenty of
 * calls and owes the plan nothing, and counting calls would send the reminder to exactly those turns.
 *
 * That last condition is what lets the reminder be answered. Reading the plan and finding nothing owed is a complete
 * reconciliation, but it leaves no mark on the file - so judging by the file's age alone, a turn that had looked and a
 * turn that had forgotten are the same turn, and the reminder would repeat on every working turn for the rest of a
 * conversation whose plan is already correct.
 *
 * Where no plan exists at all it speaks once, and then never again in that conversation. This is the harder case,
 * because until something writes a plan the injection hook has nothing to inject and the skill is only found when its
 * description happens to match - so a conversation can run to its end without the facility ever being mentioned. A hook
 * staying quiet to cost nothing is how that happens, so the cost is one sentence, once, after a turn big enough to have
 * needed it.
 *
 * WHICH SESSIONS THIS REACHES, and why detached agents are not a cost worth engineering against.
 *
 * A sub-agent started in-process shares the main session's id, and these hooks do not run for it at all. So a sub-agent
 * neither sees the plan nor is reminded of it, and whatever it did has to be recorded by the session that dispatched it.
 *
 * A detached agent - one started as its own process - does get the hooks, because it has a session id of its own. It
 * therefore has no plan file, which puts it on the branch above, and a batch of them started together would each be
 * offered a plan. The requirement that the user have spoken several times (offerMinTurns) keeps that from happening: a
 * detached agent is handed one task and nothing else, so it counts one user turn against a threshold of three and is
 * silent for the rest of its life.
 *
 * The question "can this conversation branch" subsumes "is this a detached worker", so there is no second mechanism to
 * maintain. If offers to such sessions turn up, tightening the first threshold is what to reach for, rather than adding
 * a way to recognise them - there is no payload field verified to distinguish one, and looking for a signal that happens
 * to correlate is how a check starts passing for the wrong reason.
 *
 * It does what nudge-work-plan.py does, with these pieces of Python written out below: a file read as
 * open(path, encoding="utf-8") reads it and its JSON as json.load parses it (a number written 5.0 kept apart from 5,
 * NaN and Infinity taken); repr() and str() of the values JSON gives; Python's equality between them, so that 1 == 1.0
 * == True; str.strip() over str.isspace()'s white space; slices and sorting by code point; os.stat().st_mtime as
 * Python computes it from the seconds and nanoseconds; and the patterns' $ and IGNORECASE as Python's re reads them.
 * A function with defaults takes them in order or by name in an options object given last, as plan_common.js does.
 */
const fs = require('fs');

const { PyFloat, py_float, json_dumps, search, run_cli } = require('./pycompat');
const planPath = require('./plan_path');
const changesModule = require('./changes');

/* A name a module does not have fails the require, as a missing name fails a Python import, rather than surfacing as a
   TypeError later. */
function importFrom(mod, from, names) {
  for (const name of names) {
    if (mod[name] === undefined) {
      const e = new Error(`cannot import name '${name}' from '${from}'`);
      e.name = 'ImportError';
      throw e;
    }
  }
}
// shell_command is required beside changes, as the two read a call the same way; only its presence is checked here.
importFrom(changesModule, 'changes', ['changes', 'shell_command']);
importFrom(planPath, 'plan_path', ['AFTER_OFFER', 'BRIEF_AFTER_MOVES', 'BRIEF_WIDTH', 'BRIEFED_SUFFIX', 'CLOSED_STATES',
  'COMPACTED_SUFFIX', 'MAINTAIN_SKILL', 'MAYBE_CALL', 'MAYBE_USER', 'NOTE_WORD', 'NUDGED_SUFFIX', 'OFFERED_SUFFIX',
  'QUESTION_WORD', 'SETTLED_SUFFIX', 'STOP_REENTERS', 'WAITING_ON_WORD', 'ask_how', 'brief_how', 'brief_of', 'children',
  'epoch', 'listed', 'notice_turn', 'offer_how', 'open_tail', 'peer_turn', 'plan_file', 'read_payload', 'read_turn',
  'settings', 'settle_how', 'side_file', 'spoke', 'stop_output', 'tool_calls', 'turn_began', 'write_quietly',
  'UNREAD_MARK']);
const { changes } = changesModule;
const {
  AFTER_OFFER, BRIEF_AFTER_MOVES, BRIEF_WIDTH, BRIEFED_SUFFIX, CLOSED_STATES, COMPACTED_SUFFIX, MAINTAIN_SKILL, MAYBE_CALL,
  MAYBE_USER, NOTE_WORD, NUDGED_SUFFIX, OFFERED_SUFFIX, QUESTION_WORD, SETTLED_SUFFIX, STOP_REENTERS, WAITING_ON_WORD,
  ask_how, brief_how, brief_of, children, epoch, listed, notice_turn, offer_how, open_tail, peer_turn, plan_file,
  read_payload, read_turn, settings, settle_how, side_file, spoke, stop_output, tool_calls, turn_began, write_quietly,
  UNREAD_MARK,
} = planPath;

const WINDOWS = process.platform === 'win32';

/* Where a call made without the io of run_cli writes: this process's standard output. Standard input is left out, so
   that read_payload reads this process's own as strict UTF-8. */
const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* ── The few pieces of Python the code below relies on ── */

function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const has = (d, key) => isDict(d) && Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key) on a dict. */
const get = (d, key) => (has(d, key) && d[key] !== undefined ? d[key] : null);

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (v instanceof Set) return 'set';
  if (isDict(v)) return 'dict';
  return 'object';
}

/* d.get(key), raising what Python raised when `d` is not a dict. */
function pget(d, key) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return get(d, key);
}

/* d[key], raising KeyError when it is missing. */
function item(d, key) {
  if (!has(d, key)) throw pyError('KeyError', reprStr(key));
  return d[key];
}

/* bool(v): None, False, a zero, '' and an empty list or dict are false; NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (v instanceof Set) return v.size > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return true;
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* isinstance(v, int), for which a bool counts. */
const isInt = (v) => typeof v === 'boolean' || (typeof v === 'number' && Number.isInteger(v));

/* The number Python compares `v` as, or undefined for a value that is not one. */
function numberOf(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  if (v instanceof PyFloat) return v.value;
  return undefined;
}

/* a == b for values json.load gives. The same object is equal to itself first, as Python's containers compare their
   items, so a NaN kept in both is equal; a bool equals the int it is. */
function pyEq(a, b) {
  if (a === b) return true;
  const x = numberOf(a);
  const y = numberOf(b);
  if (x !== undefined || y !== undefined) return x !== undefined && y !== undefined && x === y;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => pyEq(v, b[i]));
  }
  if (isDict(a) && isDict(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((k) => has(b, k) && pyEq(a[k], b[k]));
  }
  return false;
}

/* The values `for x in v` goes through: a list's items, a str's characters, a dict's keys. */
function iterate(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/* The characters str.isspace() is true of, which strip() takes away. */
const SPACE = new Set('\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005'
  + '\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000');

/* s.strip(). */
function strip(s) {
  let i = 0;
  let j = s.length;
  while (i < j && SPACE.has(s[i])) i += 1;
  while (j > i && SPACE.has(s[j - 1])) j -= 1;
  return s.slice(i, j);
}

/* s.lstrip(). */
function lstrip(s) {
  let i = 0;
  while (i < s.length && SPACE.has(s[i])) i += 1;
  return s.slice(i);
}

/* s[:n], in code points. */
function cpHead(s, n) {
  if (s.length <= n) return s;
  return [...s].slice(0, n).join('');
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

/* Characters str.isprintable() refuses: the Other and Separator categories, the ASCII space excepted. */
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;

/* repr() of a str, with Python's choice of quote and its escapes. */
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
    else if (n < 0x7f || !NOT_PRINTABLE.test(c)) out += c;
    else out += n <= 0xff ? `\\x${hex(n, 2)}` : n <= 0xffff ? `\\u${hex(n, 4)}` : `\\U${hex(n, 8)}`;
  }
  return out + quote;
}

/* repr() of a float. */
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
  return String(v);
}

/* str() of a value json.load can give. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* "%d" % n. */
function pyD(n) {
  const v = numberOf(n);
  if (v === undefined) throw new TypeError(`%d format: a number is required, not ${typeName(n)}`);
  return String(Math.trunc(v));
}

/* `args`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound as Python binds them: in order, then by name from a last options object, then `defaults` for the rest. */
function bind(fn, names, required, given, defaults) {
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
    throw new TypeError(`${fn}() takes from ${required} to ${names.length} positional arguments but ${args.length} were given`);
  }
  const out = names.map((_, i) => args[i]);
  for (const [k, v] of Object.entries(named)) {
    const i = names.indexOf(k);
    if (i < args.length) throw new TypeError(`${fn}() got multiple values for argument '${k}'`);
    out[i] = v;
  }
  for (let i = 0; i < names.length; i += 1) {
    if (out[i] !== undefined) continue;
    if (i < required) throw new TypeError(`${fn}() missing required positional argument: '${names[i]}'`);
    out[i] = defaults[i - required];
  }
  return out;
}

/* What json.loads raises for text that is not JSON. */
class JSONDecodeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JSONDecodeError';
  }
}

const JSON_SPACE = /[ \t\n\r]*/y;
const JSON_NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
const JSON_PLAIN = /[^"\\\x00-\x1f]*/y;
const JSON_ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const JSON_CONSTANTS = [['null', () => null], ['true', () => true], ['false', () => false], ['NaN', () => py_float(NaN)],
  ['Infinity', () => py_float(Infinity)], ['-Infinity', () => py_float(-Infinity)]];

/* json.loads(text), as Python's decoder reads it: a whole number as a number, one written with a fraction or an
   exponent, and NaN, Infinity and -Infinity, as PyFloat, so that each is written back as it was read. */
function loads(s) {
  if (typeof s !== 'string') throw new TypeError(`the JSON object must be str, bytes or bytearray, not ${typeName(s)}`);
  const refuse = (what) => { throw new JSONDecodeError(what); };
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
      if (ch !== '\\') refuse(ch === undefined ? 'Unterminated string' : 'Invalid control character');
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
        const v = value();
        Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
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
    if (m[1] === undefined && m[2] === undefined) {
      const n = Number(m[0]);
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

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* open(path, encoding="utf-8").read(): strict UTF-8, its BOM kept, \r\n and \r read as \n. */
function readText(path) {
  let text;
  try {
    text = UTF8.decode(fs.readFileSync(path));
  } catch (e) {
    if (e instanceof TypeError && e.code === 'ERR_ENCODING_INVALID_ENCODED_DATA') {
      throw pyError('UnicodeDecodeError', "'utf-8' codec can't decode the bytes: invalid utf-8");
    }
    throw e;
  }
  return text.replace(/\r\n?/g, '\n');
}

/* Whether `e` is an error of the file system, as Python's OSError. */
const isOSError = (e) => Boolean(e) && typeof e.code === 'string' && typeof e.errno === 'number';

/* os.stat(path).st_mtime, a float: the seconds plus the nanoseconds times 1e-9, the two added as doubles as Python adds
   them. */
function st_mtime(path) {
  if (typeof path === 'string' && path.includes('\u0000')) throw pyError('ValueError', 'embedded null byte');
  const ns = fs.statSync(path, { bigint: true }).mtimeNs;
  let sec = ns / 1000000000n;
  let nsec = ns % 1000000000n;
  if (nsec < 0n) {
    nsec += 1000000000n;
    sec -= 1n;
  }
  return py_float(Number(sec) + Number(nsec) * 1e-9);
}

/* os.path.exists(path). */
function exists(path) {
  try {
    fs.statSync(path);
    return true;
  } catch (_) {
    return false;
  }
}

/* ntpath.splitdrive(p): [drive, rest], the drive a letter and colon or a UNC \\server\share. */
function splitdrive(p) {
  if (p.length >= 2) {
    const n = p.replace(/\//g, '\\');
    if (n.slice(0, 2) === '\\\\' && n[2] !== '\\') {
      const index = n.indexOf('\\', 2);
      if (index === -1) return ['', p];
      let index2 = n.indexOf('\\', index + 1);
      if (index2 === index + 1) return ['', p];
      if (index2 === -1) index2 = p.length;
      return [p.slice(0, index2), p.slice(index2)];
    }
    if (n[1] === ':') return [p.slice(0, 2), p.slice(2)];
  }
  return ['', p];
}

/* os.path.dirname(p): posixpath's, or ntpath's on Windows. */
function dirname(p) {
  if (!WINDOWS) {
    const head = p.slice(0, p.lastIndexOf('/') + 1);
    return head && head !== '/'.repeat(head.length) ? head.replace(/\/+$/, '') : head;
  }
  const [drive, rest] = splitdrive(p);
  let i = rest.length;
  while (i && !'\\/'.includes(rest[i - 1])) i -= 1;
  const head = rest.slice(0, i);
  return drive + (head.replace(/[\\/]+$/, '') || head);
}

/* os.makedirs(name, exist_ok=True): raises when `name` is not a folder afterwards. */
function makedirs(name) {
  if (!name) throw pyError('FileNotFoundError', "[Errno 2] No such file or directory: ''");
  fs.mkdirSync(name, { recursive: true });
  if (!fs.statSync(name).isDirectory()) throw pyError('FileExistsError', `[Errno 17] File exists: ${reprStr(name)}`);
}

/* ── The hook ── */

// Every threshold this uses is in plan_path.DEFAULTS, where the editor's settings can override it.

// How far back from the end of the transcript the turn, and the user's turns before it, are looked for.
const TURN_TAIL = 2 * 1024 * 1024;

/* Spellings of `path` in a raw transcript line. JSON doubles a Windows path's backslashes, and a model may write the
   path with forward slashes. */
function spellings(path) {
  const quoted = json_dumps(path, { ensure_ascii: false }).slice(1, -1);
  if (typeof path !== 'string') throw pyError('AttributeError', `'${typeName(path)}' object has no attribute 'replace'`);
  return new Set([path, quoted, path.split('\\').join('/')].filter((s) => s));
}

/*
 * Shape of the current turn: [start time in epoch seconds, tool calls, changes, user turns, whether a tool call went to
 * the plan].
 *
 * With a plan, `began` (plan_path.turn_began) marks the turn's start and the backward walk stops at the first older
 * line, without counting turns; otherwise the turn starts at the user's last message. Only the tail is read, so the
 * count of turns is a lower bound, which can only make this quieter.
 *
 * `enough` is [tool calls, user turns] for a caller that only asks whether both reach those numbers. The walk then stops
 * at the turn's start when it has fewer tool calls, and otherwise once that many user turns are counted; the count of
 * turns stays a lower bound.
 *
 * Going to the plan is looked for only in the calls the model made, never anywhere else in the turn: the path is also
 * in the text this plugin injects at the start of every turn, so a search across whole rows would always find it. A
 * call to the plan's tools carries the plan's path, which they require; Codex records such a call by the tool's own name
 * (set_row) with the server in a field of its own, so the name says nothing about the server.
 *
 * Only lines holding one of plan_agent's MAYBE_CALL or MAYBE_USER strings are parsed. A line with several calls on it
 * counts as one tool call, and each of its calls is judged for a change.
 */
function turnShape(tail, plan, began, enough) {
  let started = began;
  let tools = 0;
  let changesMade = 0;
  let turns = 0;
  let reached = false;
  const names = truthy(plan) ? spellings(plan) : new Set();
  let inTurn = true;
  for (const line of tail.lines(TURN_TAIL)) {
    const maybeCall = MAYBE_CALL.some((m) => line.includes(m));
    if (!maybeCall && !MAYBE_USER.some((m) => line.includes(m))) continue;
    let row;
    try {
      row = loads(line);
    } catch (_) {
      continue;
    }
    if (!isDict(row)) continue;
    if (began !== null) {
      const at = epoch(get(row, 'timestamp'));
      if (at !== null && at < began) break;
    } else if (spoke(row)) {
      turns += 1;
      if (inTurn) {
        inTurn = false;
        started = epoch(get(row, 'timestamp'));
      }
      if (enough !== null && (tools < enough[0] || turns >= enough[1])) break;
      continue;
    }
    const calls = inTurn && maybeCall ? tool_calls(row) : [];
    if (calls.length) {
      tools += 1;
      changesMade += calls.filter(([name, given]) => changes(name, given)).length;
      if ([...names].some((n) => line.includes(n))) reached = true;
    }
  }
  return [started, tools, changesMade, turns, reached];
}

/* turn_shape(tail, plan="", began=None, enough=None). */
function turn_shape(...given) {
  return turnShape(...bind('turn_shape', ['tail', 'plan', 'began', 'enough'], 1, given, ['', null, null]));
}

// A reply that follows an English note tends to come out in English whatever language the conversation is in.
const IN_THEIR_LANGUAGE = 'The user reads anything you write after this note, so write it in the language you have been '
  + 'using with them, even though this note is in English.';

/* Every caller has already made sure the same thing is said at most once (plan_agent.stop_output says how). `io` is
   where it is written, this process's standard output when it is not given. */
function speak(payload, text, io = DEFAULT_IO) {
  if (typeof text !== 'string') throw new TypeError(`unsupported operand type(s) for +: '${typeName(text)}' and 'str'`);
  io.out(`${json_dumps(stop_output(payload, `${text} ${IN_THEIR_LANGUAGE}`))}\n`);
  return 0;
}

/* Tell a conversation that has no plan that it could keep one, at most one time.

   Having offered is remembered as an empty file beside where the plan would go: this is a new process on every turn and
   has nowhere else to put it. If the marker cannot be written the offer is not made at all - saying it on every turn
   instead is the one outcome worth avoiding, and a directory that refuses the marker would refuse the plan too. */
function offer_once(payload, path, tools, turns, limits, io = DEFAULT_IO) {
  if (tools < item(limits, 'offerMinToolCalls') || turns < item(limits, 'offerMinTurns')) return 0;
  const marker = side_file(path, OFFERED_SUFFIX);
  if (exists(marker)) return 0;
  try {
    makedirs(dirname(path));
  } catch (_) {
    return 0;
  }
  if (!write_quietly(marker, '')) return 0;
  const skill = truthy(MAINTAIN_SKILL)
    ? ` - the skill ${pyStr(MAINTAIN_SKILL)} says what a row holds and what the states mean.` : '.';
  return speak(payload,
    `This conversation is keeping no work plan. You have spoken at least ${pyD(turns)} times and this turn used ${pyD(tools)} tools, which is `
    + 'long enough for the thread it started on to be out of sight. If the work has more than one strand to come '
    + `back to, ${pyStr(offer_how(path))}${skill}${pyStr(AFTER_OFFER)} This is said once per conversation and will not be raised again.`,
    io);
}

/*
 * True when this was already said about a plan in exactly this state, and saying it again would add nothing.
 *
 * What is remembered is the plan's modification time at the moment of speaking. If the plan has not been written to
 * since, the reminder would be the same sentence about the same unrecorded state - and a reminder that did not work the
 * first time does not work on the fifth.
 *
 * A plan that HAS been written to since resets this, so forgetting again is caught again.
 *
 * Counting turns instead would be the obvious shape and does not work: the turn count comes from the tail of the
 * transcript rather than the whole of it, so it stops being monotonic once a conversation outgrows that window, and a
 * counter that can go down cannot express a cooldown. A modification time only moves forward.
 *
 * Failing to read or write the marker means speaking. Silence is the outcome worth being sure about.
 */
function said_already(path, touched) {
  const marker = side_file(path, NUDGED_SUFFIX);
  const said = pyRepr(touched);
  try {
    if (strip(readText(marker)) === said) return true;
  } catch (_) {
    // Unreadable: speak, and write the marker below.
  }
  write_quietly(marker, said);
  return false;
}

/* The plan's `doing` rows at any depth, as [number, title, since]. */
function doingRows(nodes, prefix) {
  const out = [];
  listed(nodes).forEach((node, i) => {
    if (!isDict(node)) return;
    if (truthy(prefix) && typeof prefix !== 'string') {
      throw new TypeError(`unsupported operand type(s) for +: '${typeName(prefix)}' and 'str'`);
    }
    const num = (truthy(prefix) ? `${prefix}.` : '') + String(i + 1);
    if (get(node, 'state') === 'doing') out.push([num, pyStr(or(get(node, 'title'), '')), pyStr(or(get(node, 'since'), ''))]);
    out.push(...doingRows(children(node), num));
  });
  return out;
}

/* doing_rows(nodes, prefix=""). */
function doing_rows(...given) {
  return doingRows(...bind('doing_rows', ['nodes', 'prefix'], 1, given, ['']));
}

// For `plan` below: not read yet, or read and found unreadable. Neither is a dict, a list or a value JSON gives.
class Sentinel {}
const UNREAD = new Sentinel();
const UNREADABLE = new Sentinel();

/* The plan's parsed JSON, or UNREADABLE. */
function read_plan(path) {
  try {
    return loads(readText(path));
  } catch (_) {
    return UNREADABLE;
  }
}

/* repr(sorted(rows)) for rows of three strings: sorted as tuples, by code point. */
function reprRows(rows) {
  const order = [...rows].sort((a, b) => {
    for (let i = 0; i < 3; i += 1) {
      const d = cpCompare(a[i], b[i]);
      if (d) return d;
    }
    return 0;
  });
  return `[${order.map((r) => `(${r.map(reprStr).join(', ')})`).join(', ')}]`;
}

/* One reminder per set of rows still `doing` at the end of a turn; none when this Stop follows one that kept the turn
   going (stop_hook_active). */
function settleRows(payload, path, plan) {
  if (truthy(pget(payload, 'stop_hook_active'))) return null;
  const parsed = plan === UNREAD ? read_plan(path) : plan;
  if (parsed === UNREADABLE) return null;
  const rows = doingRows(isDict(parsed) ? get(parsed, 'nodes') : null, '');
  if (!rows.length) return null;
  const seen = reprRows(rows);
  const marker = side_file(path, SETTLED_SUFFIX);
  try {
    if (strip(readText(marker)) === seen) return null;
  } catch (_) {
    // Unreadable: ask, and write the marker below.
  }
  // If the marker cannot be written, say nothing; otherwise this would repeat at the end of every turn.
  if (!write_quietly(marker, seen)) return null;
  const shown = rows.slice(0, 6).map(([num, title]) => `${num}. ${cpHead(title, 60)}`).join('; ') + (rows.length > 6 ? '; ...' : '');
  return `This turn is ending with ${rows.length} row${rows.length === 1 ? '' : 's'} still \`doing\`: ${shown}. \`doing\` is shown as work in progress, so move each one `
    + `on now: \`done\` if finished; \`waiting\` with ${pyStr(WAITING_ON_WORD)} (and ${pyStr(QUESTION_WORD)} for the user) if it waits on someone; or keep it `
    + `\`doing\` and say in ${pyStr(NOTE_WORD)} what is still running for it. ${pyStr(settle_how(path))} You will not be asked about these rows again.`;
}

/* settle(payload, path, plan=UNREAD). */
function settle(...given) {
  return settleRows(...bind('settle', ['payload', 'path', 'plan'], 2, given, [UNREAD]));
}

// A reply asks the user something when its last paragraph, without code and quoted lines, has a line ending in a
// question mark or one of the phrases below, which hand over a decision with no question mark. They are escapes because
// everything the plugin ships is in English. In order: "waiting for you to decide", "yours to decide", "you decide",
// "you decide", "still waiting for you", "waiting for you to say / answer / reply / confirm / give a word", "needs you
// to decide / confirm / sign off / judge", "only you can decide", "say ... and I will", "one word from you and". Words
// like "which" and "whether" are not on it: they turn up in statements as often as in questions.
//
// The patterns are applied as Python's re applies them: under MULTILINE, $ matches before every \n and at the end, and
// before no other line break; under IGNORECASE an i also matches the dotted capital I and the dotless i, which
// JavaScript's case folding leaves out (its folding already takes the Kelvin sign for k).
const CODE_BLOCK = /```[\s\S]*?```/u;
const INLINE_CODE = /`[^`\n]*`/u;
const ENDS_IN_QUESTION = /[?\uff1f][)\uff09\u300d"'*]*[ \t]*(?![^\n])/u;
const HANDS_OVER = new RegExp(
  '\u7b49\u4f60\u5b9a|\u7531\u4f60\u5b9a|\u4f60\u6765\u5b9a|\u4f60\u5b9a\u5427|\u8fd8\u7b49\u4f60'
  + '|\u7b49\u4f60(?:\u8bf4|\u7b54|\u56de|\u786e\u8ba4|\u4e00\u53e5)'
  + '|\u9700\u8981\u4f60(?:\u51b3\u5b9a|\u786e\u8ba4|\u62cd\u677f|\u5224\u65ad)'
  + '|\u53ea\u6709\u4f60\u80fd\u5b9a'
  + '|\u4f60\u8bf4[^\u3002\\n]{0,12}\u6211\u5c31|\u4f60\u4e00\u53e5\u8bdd\u5c31'
  + '|your call|you dec[i\u0130\u0131]de|let me know|wa[i\u0130\u0131]t[i\u0130\u0131]ng (?:for|on) you', 'iu');

/* re.sub(pattern, repl, text): every match replaced. */
const sub = (re, repl, text) => text.replace(new RegExp(re.source, `${re.flags}g`), repl);

function asks_user(reply) {
  if (typeof reply !== 'string') throw new TypeError('expected string or bytes-like object');
  let text = sub(INLINE_CODE, ' ', sub(CODE_BLOCK, ' ', reply));
  text = text.split('\n').filter((line) => !lstrip(line).startsWith('>')).join('\n');
  const paragraphs = text.split(/\n[ \t]*\n/).filter((p) => strip(p));
  const last = paragraphs.length ? paragraphs[paragraphs.length - 1] : '';
  return Boolean(search(ENDS_IN_QUESTION, last) || search(HANDS_OVER, last));
}

/* Whether some row's `asked` is at or after `began` (epoch seconds). `asked` is written to the second, so the
   comparison is too. */
function asked_since(nodes, began) {
  for (const node of listed(nodes)) {
    if (!isDict(node)) continue;
    const at = truthy(get(node, 'question')) ? epoch(get(node, 'asked')) : null;
    if (at !== null && at >= Math.trunc(began)) return true;
    if (asked_since(children(node), began)) return true;
  }
  return false;
}

/* Whether a row waits on the user, as the Conversations view counts it. */
function waits_on_user(nodes) {
  for (const node of listed(nodes)) {
    if (!isDict(node)) continue;
    if (get(node, 'waitingOn') === 'user' && ['waiting', 'discussing'].includes(get(node, 'state'))) return true;
    if (waits_on_user(children(node))) return true;
  }
  return false;
}

/*
 * Speaks when the last reply asks the user something and the plan has no record of it.
 *
 * The Conversations view lists only the questions written on rows, and a conversation told to put its questions there
 * can still leave one in the reply only.
 *
 * The reply comes from the Stop event's `last_assistant_message`. A question counts as recorded when a row command or
 * tool stamped its `asked` during the turn, or when a row already waits on the user, since the view then shows the
 * conversation waiting for them and a reply often ends by bringing that question up again. A new question asked while
 * an older one is open is not caught. It stays quiet on a Stop that follows one that kept the turn going
 * (stop_hook_active), or it would ask again after its own reminder.
 *
 * A caller that already has the turn's start, as turn_shape gives it, passes it as `began`.
 */
function unrecordedQuestion(payload, path, tail, plan, began) {
  if (truthy(pget(payload, 'stop_hook_active'))) return null;
  const reply = pget(payload, 'last_assistant_message');
  if (typeof reply !== 'string' || !asks_user(reply)) return null;
  let start = began;
  if (start === UNREAD) {
    start = turn_began(path, payload, { mark: UNREAD_MARK });
    if (start === null) start = turnShape(tail, '', null, [0, 1])[0];
  }
  if (start === null) return null;
  const parsed = plan === UNREAD ? read_plan(path) : plan;
  if (parsed === UNREADABLE) return null;
  const nodes = isDict(parsed) ? get(parsed, 'nodes') : null;
  if (asked_since(nodes, start) || waits_on_user(nodes)) return null;
  return 'Your last reply may be asking the user something, but no row got a question this turn. Put each thing '
    + `you need from the user on a row of its own: ${pyStr(ask_how(path))} Offers to carry on do not count. If it is already on a row, `
    + 'or needs no answer, stop here without writing more.';
}

/* unrecorded_question(payload, path, tail, plan=UNREAD, began=UNREAD). */
function unrecorded_question(...given) {
  return unrecordedQuestion(...bind('unrecorded_question', ['payload', 'path', 'tail', 'plan', 'began'], 3, given,
    [UNREAD, UNREAD]));
}

function main(argv = DEFAULT_IO.argv, io = DEFAULT_IO) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  // Where speaking keeps the turn going, the Stop that follows carries stop_hook_active; saying anything then would be
  // this hook talking to its own reminder.
  if (!isDict(payload) || (truthy(STOP_REENTERS) && truthy(get(payload, 'stop_hook_active')))) return 0;
  const path = plan_file(payload, { directory: null });
  if (!truthy(path)) return 0;
  const limits = settings();
  if (!truthy(item(limits, 'enabled'))) return 0;
  const mark = read_turn(path);
  // Anything asked of a steward at the end of a notice's turn costs it one more reply to the user, about nothing.
  if (notice_turn(path, payload, { mark })) return 0;
  const tail = open_tail(get(payload, 'transcript_path'));
  if (tail === null || tail === undefined) return 0;
  if (!exists(path)) {
    // Offered once already: nothing left to say, and nothing worth reading the transcript for.
    if (exists(side_file(path, OFFERED_SUFFIX))) return 0;
    const [started, tools, , turns] = turnShape(tail, '', null,
      [item(limits, 'offerMinToolCalls'), item(limits, 'offerMinTurns')]);
    if (started === null) return 0;
    return offer_once(payload, path, tools, turns, limits, io);
  }
  // With a plan the count of user turns is not used, so the walk can stop at the turn's start.
  const shape = turnShape(tail, path, turn_began(path, payload, { mark }), [0, 1]);
  // A message from another session that was only read or passed on left nothing to record; asking costs a reply.
  if (shape[2] === 0 && peer_turn(path, payload, { mark })) return 0;
  const plan = read_plan(path);
  const texts = [reconcile(path, limits, shape), settleRows(payload, path, plan),
    unrecordedQuestion(payload, path, tail, plan, shape[0]), briefDue(payload, path, shape, limits, plan)].filter(truthy);
  return texts.length ? speak(payload, texts.join('\n\n'), io) : 0;
}

/* `shape` unpacked into its five parts, as Python unpacks a tuple. */
function five(shape) {
  const parts = [...iterate(shape)];
  if (parts.length < 5) throw pyError('ValueError', `not enough values to unpack (expected 5, got ${parts.length})`);
  if (parts.length > 5) throw pyError('ValueError', 'too many values to unpack (expected 5)');
  return parts;
}

function reconcile(path, limits, shape) {
  const [started, , changedCount, , reached] = five(shape);
  if (started === null) return null;
  if (changedCount < item(limits, 'nudgeMinChanges')) return null;
  // Reading the plan settles it as much as writing does. Reconciling begins by looking, and a turn that looked and
  // found nothing owed has reconciled - there is nothing else it could do. Without this the reminder had no way to be
  // answered: reading leaves no mark on the file, so it repeated on every working turn for the rest of a conversation
  // whose plan was already correct, which is precisely how a reminder stops being read.
  if (truthy(reached)) return null;
  let touched;
  try {
    touched = st_mtime(path);
  } catch (_) {
    return null;
  }
  if (touched >= started) return null;
  if (said_already(path, touched)) return null;
  return `This turn changed ${pyD(changedCount)} things and neither read nor updated the work plan (${pyStr(path)}). Reconcile it before finishing: `
    + 'add what this turn opened, close what it finished, and leave the rest alone. Reading it and finding nothing '
    + 'owed is a complete answer, but read it in the turn so this can tell. Only the user\'s word moves a row to '
    + '"todo". This will not be said again until the plan has been written to.';
}

/* Whether to ask for a new status: the turn made a tool call or the plan was written during it, and the status was
   not, and no earlier Stop in this turn asked already.

   A status written during the turn counts even if rows changed after it. Otherwise a turn that wrote the status and
   then closed a row would be asked for it again.

   One exchange can end in several Stops, so the start time of the turn that was asked goes into `keep`
   (BRIEFED_SUFFIX), and a later Stop in the same turn does not ask again. The start time is a float, as Python has
   it, and is written as one. */
function status_owed(path, brief, shape, keep) {
  const started = shape[0];
  const tools = shape[1];
  if (started === null) return false;
  let written;
  try {
    written = st_mtime(path) >= started;
  } catch (e) {
    if (!isOSError(e)) throw e;
    written = false;
  }
  // `statusAt` is written to the second, so the comparison is too.
  const statusAt = item(brief, 'statusAt');
  if (!(truthy(tools) || written) || (statusAt !== null && statusAt >= Math.trunc(started))) return false;
  if (pyEq(get(keep, 'statusTurn'), started)) return false;
  keep.statusTurn = py_float(started);
  return true;
}

function read_side(path, suffix) {
  try {
    return strip(readText(side_file(path, suffix)));
  } catch (_) {
    return '';
  }
}

/* What the end of a turn last asked about the brief (BRIEFED_SUFFIX), as a dict. */
function read_briefed(path) {
  let kept;
  try {
    kept = loads(readText(side_file(path, BRIEFED_SUFFIX)));
  } catch (_) {
    kept = {};
  }
  return isDict(kept) ? kept : {};
}

/* Why the summary should be written again, or null.

   It is due when there is none and the plan has rows; when a top-level row was added, removed or closed after it was
   written; and at the end of the first turn after a compaction later than it (COMPACTED_SUFFIX, written by
   resume-work-plan), since after a compaction the summary is the main record of what the conversation is for. Changes
   below the top level do not count.

   A reason is not repeated until the plan or the summary changes; what was asked is recorded in `keep`, which the
   caller writes beside the plan (BRIEFED_SUFFIX), and `kept` is that record as it was read. A removed row has no
   timestamp, so removals are found by comparing the number of top-level rows with the number at the first turn to end
   after the summary was written. */
function summary_owed(path, plan, brief, kept, keep) {
  const top = listed(pget(plan, 'nodes')).filter(isDict);
  const stamp = typeof item(brief, 'summaryStamp') === 'string' ? brief.summaryStamp : '';
  if (!pyEq(get(keep, 'summaryAt'), stamp) || !isInt(get(keep, 'top'))) {
    keep.summaryAt = stamp;
    keep.top = top.length;
  }
  const at = item(brief, 'summaryAt');
  let reasons = [];
  let key = null;
  if (!truthy(item(brief, 'summary'))) {
    if (top.length) {
      reasons.push('has not been written, and the plan has rows');
      key = ['none', top.length];
    }
  } else if (at !== null) {
    const after = (field) => top.map((n, i) => [n, i + 1]).filter(([n]) => (epoch(get(n, field)) || 0) > at).map(([, i]) => i);
    const closed = after('closed').filter((i) => CLOSED_STATES.includes(get(top[i - 1], 'state')));
    const opened = after('opened');
    if (closed.length) {
      reasons.push(`was written before row${closed.length === 1 ? '' : 's'} ${closed.join(', ')} at the top of the plan `
        + `${closed.length === 1 ? 'was' : 'were'} closed`);
    }
    if (opened.length || !pyEq(top.length, item(keep, 'top'))) {
      reasons.push('was written before rows were added to or taken out of the top of the plan');
    }
    if (reasons.length) key = [stamp, closed, opened, top.length];
  }
  if (key !== null && pyEq(get(keep, 'asked'), key)) {
    reasons = [];
    key = null;
  }
  const marker = read_side(path, COMPACTED_SUFFIX);
  const compacted = epoch(marker);
  if (compacted !== null && (at === null || compacted > at) && !pyEq(get(kept, 'compacted'), marker)
    && truthy(item(brief, 'summary'))) {
    reasons.push('was written before the context was compacted');
    keep.compacted = marker;
  }
  if (key !== null) keep.asked = key;
  return reasons.join('; it ') || null;
}

/* Whether any row in `nodes` or below them was added, closed or changed state at or after `started`.

   The row command writes these times (`opened`, `closed`, `since`) in whole seconds, so `started` is cut to whole
   seconds before the comparison. */
function moved_since(nodes, started) {
  for (const node of iterate(nodes)) {
    if (!isDict(node)) continue;
    if (['since', 'opened', 'closed'].some((k) => (epoch(get(node, k)) || 0) >= Math.trunc(started))) return true;
    if (moved_since(children(node), started)) return true;
  }
  return false;
}

/* One paragraph asking for whichever parts of the brief are out of date, or null.

   Nothing is asked when stop_hook_active is set, because that Stop follows this hook's own reminder. */
function briefDue(payload, path, shape, limits, plan) {
  if (!truthy(item(limits, 'brief')) || truthy(pget(payload, 'stop_hook_active'))) return null;
  const parsed = plan === UNREAD ? read_plan(path) : plan;
  if (!isDict(parsed)) return null;
  if (truthy(BRIEF_AFTER_MOVES) && (shape[0] === null || !moved_since(listed(get(parsed, 'nodes')), shape[0]))) return null;
  const brief = brief_of(parsed);
  const kept = read_briefed(path);
  const keep = { ...kept };
  const summary = summary_owed(path, parsed, brief, kept, keep);
  const status = status_owed(path, brief, shape, keep);
  if (!pyEq(keep, kept) && !write_quietly(side_file(path, BRIEFED_SUFFIX), json_dumps(keep))) {
    // Without the record, the same request would be made at the end of every turn, or at every Stop of one.
    return null;
  }
  if (!summary && !status) return null;
  const said = [];
  const parts = [];
  if (summary) {
    parts.push('summary');
    said.push(`The summary of this conversation ${summary}. It says what the conversation is for, the stage it has `
      + `reached, and the decisions made that later work must not forget, at most ${pyD(item(BRIEF_WIDTH, 'summary'))} wide.`);
  }
  if (status) {
    parts.push('status');
    said.push(`This turn did work, and the status ${brief.statusAt === null ? 'has not been written yet' : 'was last written before the turn began'}. `
      + `It says in three parts what you are doing (at most ${pyD(item(BRIEF_WIDTH, 'doing'))} wide), `
      + `the latest progress (${pyD(item(BRIEF_WIDTH, 'progress'))}), and who it waits on or the next step (${pyD(item(BRIEF_WIDTH, 'next'))}); write none in a part with `
      + 'nothing to say.');
  }
  said.push('Write for someone who stepped away and has to pick up the moment they are back: in the language this '
    + 'conversation is held in, with no names coined during it, the gist and not the details. A width counts a '
    + `CJK character as 2 and any other as 1. ${pyStr(brief_how(path, parts))}`);
  return said.join(' ');
}

/* brief_due(payload, path, shape, limits, plan=UNREAD). */
function brief_due(...given) {
  return briefDue(...bind('brief_due', ['payload', 'path', 'shape', 'limits', 'plan'], 4, given, [UNREAD]));
}

module.exports = {
  TURN_TAIL, spellings, turn_shape, IN_THEIR_LANGUAGE, speak, offer_once, said_already, doing_rows, UNREAD, UNREADABLE,
  read_plan, settle, CODE_BLOCK, INLINE_CODE, ENDS_IN_QUESTION, HANDS_OVER, asks_user, asked_since, waits_on_user,
  unrecorded_question, main, reconcile, status_owed, read_side, read_briefed, summary_owed, moved_since, brief_due,
};

if (require.main === module) run_cli(main);
