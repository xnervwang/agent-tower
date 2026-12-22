// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/peeking.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * A supervisor's look at one conversation (Agent Tower's docs/protocol.md, "Shared functions"), for a supervisor of any
 * agent: steward-peek.js prints what peek() gives, and the supervise_peek tool of the Codex and OpenCode plugins
 * returns it.
 *
 * peek(caller, key) gives the conversation's title and who set it, from the title record beside its plan
 * (plan_common.read_title), its state, the model it uses next, the brief it keeps in its plan (its summary and the three
 * parts of its status), its plan's open rows with the questions it has for the user, and the text it wrote after the
 * user's last message, without tool calls, tool output or thinking. With `said`, it
 * gives the user's latest messages in that conversation instead, oldest first, each with its time: what was typed into it,
 * also while a turn ran (queued_text()), and not messages from other sessions or notices, nor a message another
 * conversation sent through Agent Tower, whose first line says so (messaging.is_message). Only the words of a message
 * count, so one of images alone is not listed. A message a supervisor sent there is marked with the supervisor's name:
 * one sent for the user, whose first line Agent Tower writes (supervisor_line.js), and a lead's hand-over note or a new
 * lead's first message (LEAD_LINE). A supervisor checks a handoff against them. Nothing is written.
 *
 * A Claude Code conversation's state comes from Claude Code's session records and the rest from its transcript. For
 * another agent's conversation, whose key is "<source id>:<session id>" (steward_table.js), the state comes from Agent
 * Tower's attention files (agent_states.js) and the plan from the path the Supervisor panel recorded in stewards.json. The
 * latest reply and the user's messages come from <session id>.reply.json, which its agent writes beside that plan at the
 * end of each turn: { format, at, lastUserAt, said: [{ text, at }], reply }, cut to the limits below already. It is read
 * there whether or not the plan has been written yet; only the recorded path counts, except for the conversation asking
 * about itself when its script names its agent's plans folder (peek()'s `own`).
 *
 * Functions with defaults take their parameters in order, or by name in an options object given last
 * (peek(caller, key, { said: true })).
 */
const fs = require('fs');
const os = require('os');

const { OPEN_STATES, STEWARD_NOTICES, TITLE_EVERY, children, listed, model_choice, model_name, open_tail, past_notices,
  read_model, read_title, utc_minute } = require('./plan_common');
const { is_message } = require('./messaging');
const { alive, claude_record_elsewhere } = require('./proc_alive');
const agent_states = require('./agent_states');
const steward_table = require('./steward_table');
const { is_object: isDict } = require('./pycompat');

const TAIL_BYTES = 4 * 1024 * 1024;
const MAX_REPLY_CHARS = 6000;
const MAX_SAID = 5;
const MAX_SAID_CHARS = 2000;
// Text that reaches a conversation as a user message without the user typing it.
const NOT_TYPED = ['<cross-session-message', '<task-notification'].concat(STEWARD_NOTICES);
const STATE_WORDS = { busy: 'working', shell: 'running a command', waiting: 'waiting for the user', idle: 'idle' };
// A raw transcript line holding this has a tool result block: it is neither a message the user typed nor a reply.
// The quotes inside a JSON string are escaped, so the text can only be the line's own structure.
const TOOL_RESULT = '"type":"tool_result"';
// How a hand-over note and a new lead's first message begin.
const LEAD_LINE = /^From your (?:new )?lead supervisor "(.*)": /;
// LEAD_LINE as it matches: Python's . is anything but a line feed, where JavaScript's also leaves out \r, \u2028
// and \u2029.
const LEAD_MATCH = /^From your (?:new )?lead supervisor "([^\n]*)": /;
const REPLY_SUFFIX = '.reply.json';
const REPLY_FORMAT = 1;
const NOBODY_SAID = 'No message from the user was found in that conversation.';

/*
 * What the code below needs of Python's semantics: truthiness, dict.get() on what a file held, str() and repr() of a JSON
 * value (a number Python read as a float is told apart by FLOATS), str.strip()/split() with Python's white space, lengths
 * and slices in code points, os.path as posixpath or ntpath, glob in the directory's own order, os.path.getmtime, and the
 * time module's gmtime/strftime.
 */
const WINDOWS = process.platform === 'win32';
const SEPS = WINDOWS ? '\\/' : '/';

const WS = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const WS_RUN = new RegExp(`[${WS}]+`);
const WS_ENDS = new RegExp(`^[${WS}]+|[${WS}]+$`, 'g');
const WS_HEAD = new RegExp(`^[${WS}]+`);
/* str.strip(), str.lstrip() and " ".join(str.split()). */
const strip = (s) => s.replace(WS_ENDS, '');
const lstrip = (s) => s.replace(WS_HEAD, '');
const words = (s) => s.split(WS_RUN).filter(Boolean).join(' ');
/* len(s), s[:n] and s[-n:], counted in code points as Python counts a str. */
const cpLen = (s) => [...s].length;
const cpHead = (s, n) => [...s].slice(0, n).join('');
const cpTail = (s, n) => [...s].slice(-n).join('');
/* Python's order of two str: by code point, where JavaScript's < compares UTF-16 units. */
function cmpStr(a, b) {
  if (a === b) return 0;
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i += 1) {
    const p = x[i].codePointAt(0);
    const q = y[i].codePointAt(0);
    if (p !== q) return p < q ? -1 : 1;
  }
  return x.length < y.length ? -1 : x.length > y.length ? 1 : 0;
}

const own = (d, key) => Object.prototype.hasOwnProperty.call(d, key);

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false; NaN is true. Unlike
   pycompat's truthy, any object but a list counts by its own keys (a PyFloat is true, an empty Set false) and a bigint
   is true. */
function truthy(v) {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

/* For each object or list load_json() read, the keys whose number was written as a float (1.0, 1e3): Python reads them
   as floats, which a JavaScript number cannot tell from an integer. */
const FLOATS = new WeakMap();
const floatAt = (holder, key) => {
  const keys = holder !== null && typeof holder === 'object' ? FLOATS.get(holder) : undefined;
  return Boolean(keys) && keys.has(String(key));
};

/* json.loads(text): JSON as Python reads it, which takes NaN, Infinity and -Infinity for numbers. Each number written as
   a float is noted in FLOATS. A text Python cannot read throws SyntaxError, Python's ValueError. */
function load_json(text) {
  const tag = `NaN ${Math.random()}`;
  const nan = `\u0000${tag}`;
  let src = text;
  if (/NaN|Infinity/.test(text)) {
    /* Python's words for the numbers JSON has no words for, outside strings, become JSON that reads back as the same
       numbers; the spaces keep them from running into what is next to them, which Python does not take either. */
    let out = '';
    let last = 0;
    let i = 0;
    while (i < text.length) {
      if (text[i] === '"') {
        i += 1;
        while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
        i += 1;
        continue;
      }
      const word = text.startsWith('NaN', i) ? 'NaN' : text.startsWith('Infinity', i) ? 'Infinity'
        : text.startsWith('-Infinity', i) ? '-Infinity' : '';
      if (!word) {
        i += 1;
        continue;
      }
      out += text.slice(last, i) + (word === 'NaN' ? ` "\\u0000${tag}" ` : word === 'Infinity' ? ' 1e999 ' : ' -1e999 ');
      i += word.length;
      last = i;
    }
    src = out + text.slice(last);
  }
  return JSON.parse(src, function revive(key, value, context) {
    if (key === nan) throw new SyntaxError('Expecting property name enclosed in double quotes');
    if (value === nan) return NaN;
    if (typeof value === 'number' && context && typeof context.source === 'string' && /[.eE]/.test(context.source)) {
      let keys = FLOATS.get(this);
      if (!keys) FLOATS.set(this, (keys = new Set()));
      keys.add(key);
    }
    return value;
  });
}

const DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
/* json.load() of open(file, encoding="utf-8"): bytes that are not UTF-8 fail, and a byte order mark stays, which Python's
   json refuses. */
const read_json = (file) => load_json(DECODER.decode(fs.readFileSync(file)));
/* Whether `e` is what Python's OSError or ValueError would have been for a read of a file as JSON. */
const readFailed = (e) => Boolean(e) && (typeof e.syscall === 'string' || e instanceof SyntaxError
  || e.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' || e.code === 'ERR_INVALID_ARG_VALUE');

/* Python's name for the type of `v`, as its messages give it; `isFloat` for a whole number Python read as a float.
   Unlike pycompat's type_name, a PyFloat is a dict here: this module keeps a float as a number with `isFloat`. */
function typeName(v, isFloat = false) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return isFloat || !Number.isInteger(v) ? 'float' : 'int';
  if (Array.isArray(v)) return 'list';
  return typeof v === 'object' ? 'dict' : typeof v;
}

class AttributeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AttributeError';
  }
}
class KeyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'KeyError';
  }
}
class ValueError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValueError';
  }
}

/* d.get(key, dflt) for `d` read from JSON, which raises unless `d` is a dict; `isFloat` when `d` is a number Python read as
   a float. */
function get(d, key, dflt = null, isFloat = false) {
  if (!isDict(d)) throw new AttributeError(`'${typeName(d, isFloat)}' object has no attribute 'get'`);
  return own(d, key) ? d[key] : dflt;
}
/* `holder.get(key) or {}`, then .get(name) of that. */
function getIn(holder, key, name) {
  const v = get(holder, key);
  return truthy(v) ? get(v, name, null, floatAt(holder, key)) : null;
}
/* CONSTANT.get(key, dflt) for a table of this file, whose keys are strings. */
function lookup(d, key, dflt) {
  if (Array.isArray(key) || isDict(key)) throw new TypeError(`unhashable type: '${typeName(key)}'`);
  return typeof key === 'string' && own(d, key) ? d[key] : dflt;
}
/* The items `for x in v` gives. */
function iterate(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}
/* `a, b, c, d = v` for a sequence `v` of four. */
function unpack(v, n) {
  const items = iterate(v);
  if (items.length < n) throw new ValueError(`not enough values to unpack (expected ${n}, got ${items.length})`);
  if (items.length > n) throw new ValueError(`too many values to unpack (expected ${n})`);
  return items;
}

/* repr() of str `s`. */
const UNPRINTED = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;
function reprString(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === quote || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch !== ' ' && UNPRINTED.test(ch)) {
      const [mark, width] = c < 0x100 ? ['x', 2] : c < 0x10000 ? ['u', 4] : ['U', 8];
      out += `\\${mark}${c.toString(16).padStart(width, '0')}`;
    } else out += ch;
  }
  return out + quote;
}
/* repr() of float `n`. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e16 || abs < 1e-4)) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  if (Object.is(n, -0)) return '-0.0';
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
}
/* str() of number `n`, a float when `isFloat` or not whole. */
function numberStr(n, isFloat) {
  if (isFloat || !Number.isFinite(n) || !Number.isInteger(n)) return floatRepr(n);
  return Math.abs(n) < 1e21 ? String(n === 0 ? 0 : n) : BigInt(n).toString();
}
/* str() of a JSON value `v`; `isFloat` when it is a number Python read as a float. */
function pyStr(v, isFloat = false) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return numberStr(v, isFloat);
  if (typeof v === 'string') return v;
  return pyRepr(v, isFloat);
}
/* repr() of a JSON value `v`, its items' floats told apart by FLOATS. */
function pyRepr(v, isFloat = false) {
  if (typeof v === 'string') return reprString(v);
  if (Array.isArray(v)) return `[${v.map((x, i) => pyRepr(x, floatAt(v, i))).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${reprString(k)}: ${pyRepr(v[k], floatAt(v, k))}`).join(', ')}}`;
  return pyStr(v, isFloat);
}
/* str(holder[key]) for a value read from `holder`. */
const strAt = (holder, key) => pyStr(holder[key], floatAt(holder, key));

/* Python's messages for the errors a file system call ends with, as its OSError gives them. */
const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', EIO: 'Input/output error', EACCES: 'Permission denied',
  ENOTDIR: 'Not a directory', EISDIR: 'Is a directory', EINVAL: 'Invalid argument', ENAMETOOLONG: 'File name too long',
  ELOOP: 'Too many levels of symbolic links',
};
const OS_ERROR_NAMES = { ENOENT: 'FileNotFoundError', EACCES: 'PermissionError', EPERM: 'PermissionError',
  EISDIR: 'IsADirectoryError', ENOTDIR: 'NotADirectoryError' };
/* The OSError Python raised for file system error `e` of a call on `file`. */
function osError(e, file) {
  if (!e || typeof e.code !== 'string' || typeof e.syscall !== 'string') return e;
  const n = os.constants.errno[e.code];
  const err = new Error(`[Errno ${n}] ${STRERROR[e.code] || e.code}: ${reprString(file)}`);
  err.name = OS_ERROR_NAMES[e.code] || 'OSError';
  err.code = e.code;
  return err;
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
/* os.fspath(v) for a string: `v` itself, or the TypeError Python raised for anything else. */
function fspath(v) {
  if (typeof v === 'string') return v;
  throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(v)}`);
}
/* os.path.join(a, ...parts). */
function join(a, ...parts) {
  const first = fspath(a);
  parts.forEach(fspath);
  if (!WINDOWS) {
    let out = first;
    for (const b of parts) {
      if (b.startsWith('/')) out = b;
      else if (!out || out.endsWith('/')) out += b;
      else out += `/${b}`;
    }
    return out;
  }
  let [drive, rest] = splitdrive(first);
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
/* os.path.splitext(p)[0]: `p` without its extension, the last dot after the last separator that the name does not
   begin with. */
function splitextRoot(p) {
  const s = fspath(p);
  let sep = s.lastIndexOf('/');
  if (WINDOWS) sep = Math.max(sep, s.lastIndexOf('\\'));
  const dot = s.lastIndexOf('.');
  if (dot > sep) {
    for (let i = sep + 1; i < dot; i += 1) if (s[i] !== '.') return s.slice(0, dot);
  }
  return s;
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
/* os.path.getmtime(file): the st_mtime float Python makes of the seconds and nanoseconds. */
function getmtime(file) {
  let st;
  try {
    st = fs.statSync(fspath(file), { bigint: true });
  } catch (e) {
    throw osError(e, file);
  }
  const ns = st.mtimeNs;
  const s = ns / 1000000000n;
  const rem = ns % 1000000000n;
  return Number(s) + Number(rem) * 1e-9;
}
/* Whether a link or anything else is at `file` (os.path.lexists). */
function lexists(file) {
  try {
    fs.lstatSync(file);
    return true;
  } catch (_) {
    return false;
  }
}
/* The names in folder `dir`, in the order the folder gives them, as os.scandir() lists them: with `dirsOnly`, those
   that are folders or links to one. Empty when the folder cannot be read. */
function scandir(dir, dirsOnly) {
  const out = [];
  let d;
  try {
    d = fs.opendirSync(dir);
  } catch (_) {
    return out;
  }
  try {
    for (let e = d.readSync(); e; e = d.readSync()) {
      if (!dirsOnly) {
        out.push(e.name);
        continue;
      }
      let isDir = e.isDirectory();
      if (!isDir && (e.isSymbolicLink() || !(e.isFile() || e.isFIFO() || e.isSocket() || e.isBlockDevice() || e.isCharacterDevice()))) {
        try { isDir = fs.statSync(join(dir, e.name)).isDirectory(); } catch (_) { isDir = false; }
      }
      if (isDir) out.push(e.name);
    }
  } catch (_) {
    /* As os.scandir() stops at an error in the listing. */
  } finally {
    d.closeSync();
  }
  return out;
}
/* glob.glob(join(dir, "*" + suffix)), or with `dirsOnly` the folders glob.glob(join(dir, "*")) gives: the names that
   do not begin with a dot, ending in `suffix` (in any case on Windows, as fnmatch takes them there). */
function globIn(dir, suffix, dirsOnly) {
  const end = WINDOWS ? suffix.toLowerCase() : suffix;
  return scandir(dir, dirsOnly).filter((n) => !n.startsWith('.') && (WINDOWS ? n.toLowerCase() : n).endsWith(end))
    .map((n) => join(dir, n));
}

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound to the parameters as Python binds them: in order, then by name from a last options object. A parameter not given
   is undefined. */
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
  const missing = names.slice(0, required).filter((k, i) => i >= args.length && !own(named, k));
  if (missing.length) {
    const list = missing.map((k) => `'${k}'`);
    const said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    throw new TypeError(`${fn}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${said}`);
  }
  return out;
}
/* `impl` taking its parameters `names` in order or by name (bind()). */
function kw(names, required, impl) {
  const fn = (...given) => impl(...bind(impl.name, names, required, given));
  Object.defineProperty(fn, 'name', { value: impl.name });
  return fn;
}
/* A parameter's value: `dflt` when it was not given. */
const given = (v, dflt) => (v === undefined ? dflt : v);

function claude_dir() {
  return process.env.CLAUDE_CONFIG_DIR || join(home(), '.claude');
}

/* Claude Code's session records for `sid` that name a process, as [pid, status, cwd, elsewhere], `elsewhere` true
   for a record another machine sharing this home folder wrote (its pidDomain), whose pid cannot be checked here. */
function records_of(sid) {
  const out = [];
  for (const file of globIn(join(claude_dir(), 'sessions'), '.json', false)) {
    let rec;
    try {
      rec = read_json(file);
    } catch (e) {
      if (readFailed(e)) continue;
      throw e;
    }
    if (!isDict(rec)) continue;
    const id = get(rec, 'sessionId');
    if (pyStr(truthy(id) ? id : '', floatAt(rec, 'sessionId')).toLowerCase() !== sid) continue;
    const pid = get(rec, 'pid');
    /* A bool is an int to Python; a number written as a float is not. */
    if (!(typeof pid === 'boolean' || (typeof pid === 'number' && Number.isInteger(pid) && !floatAt(rec, 'pid')))) continue;
    const cwd = get(rec, 'cwd');
    out.push([pid, get(rec, 'status'), typeof cwd === 'string' ? cwd : '', claude_record_elsewhere(get(rec, 'pidDomain'))]);
  }
  return out;
}

/* `records` is records_of(sid) when the caller has read it. Another machine's record counts as running, in the state
   it gives. */
const state_of = kw(['sid', 'records'], 1, function state_of(sid, records) {
  const found = [];
  for (const r of iterate(given(records, null) === null ? records_of(sid) : records)) {
    const [pid, status, , away] = unpack(r, 4);
    if (truthy(away) || alive(pid)) found.push(lookup(STATE_WORDS, status, 'running'));
  }
  if (!found.length) return 'not running';
  const busy = found.find((w) => w !== 'idle');
  return busy === undefined ? 'idle' : busy;
});

function plan_lines(path) {
  let plan;
  try {
    plan = read_json(fspath(path));
  } catch (e) {
    if (readFailed(e)) return ['(no work plan)'];
    throw e;
  }
  const out = [];
  const walk = (nodes, prefix) => {
    listed(nodes).forEach((n, k) => {
      if (!isDict(n)) return;
      const num = `${prefix ? `${prefix}.` : ''}${k + 1}`;
      if (OPEN_STATES.includes(get(n, 'state'))) {
        const title = get(n, 'title');
        let line = `${num}. [${pyStr(get(n, 'state'))}] ${truthy(title) ? strAt(n, 'title') : ''}`;
        if (get(n, 'waitingOn') === 'user' && truthy(get(n, 'question'))) line += `\n     question for the user: ${strAt(n, 'question')}`;
        out.push(line);
      }
      walk(children(n), num);
    });
  };
  walk(isDict(plan) ? get(plan, 'nodes') : null, '');
  return out.length ? out : ['(no open rows)'];
}

/* The title of conversation `key` and who set it, from the title record beside `plan`. */
const title_line = kw(['plan', 'table', 'key', 'now_ms'], 3, function title_line(plan, table, key, now_ms) {
  const rec = truthy(plan) ? read_title(plan) : null;
  if (!truthy(rec) || !truthy(rec.title)) {
    const known = steward_table.title_of(table, key);
    return `title: ${truthy(known) ? `"${pyStr(known)}"; ` : ''}who set it is not recorded.`;
  }
  const at = truthy(rec.at) ? ` at ${utc_minute(rec.at)}` : '';
  const by = rec.by;
  if (by === 'user') return `title: "${rec.title}", set by the user${at}; suggest a change instead of renaming it.`;
  if (by === 'extension') return `title: "${rec.title}", set automatically by its agent or extension${at}.`;
  const steward = steward_table.steward_key(rec.steward) || rec.steward;
  const who = by === 'self' ? 'the conversation itself'
    : truthy(steward) ? `the supervisor ${steward_table.name_of(table, steward)}` : 'a supervisor';
  const now = given(now_ms, null) !== null ? now_ms : Date.now();
  const again = rec.at + TITLE_EVERY * 1000;
  const wait = truthy(rec.at) && now < again ? `; not to be renamed again before ${utc_minute(again)} unless the user asks` : '';
  return `title: "${rec.title}", set by ${who}${at}${wait}.`;
});

function model_lines(plan) {
  const rec = truthy(plan) ? read_model(plan) : null;
  if (!truthy(rec)) return [];
  const name = model_name(rec.label, rec.model);
  const line = `Model: ${name}${truthy(rec.model) ? ` (${rec.model})` : ''}`;
  const out = [line + (truthy(rec.effort) ? `, effort ${rec.effort}` : '')];
  if (truthy(rec.choices)) out.push(`It can switch to: ${rec.choices.map((c) => model_choice(c)).join(', ')}`);
  const change = rec.change;
  if (truthy(change)) {
    const was = change.from;
    const by = truthy(change.byTitle) ? `"${change.byTitle}"` : truthy(change.by) ? change.by : 'a supervisor';
    const at = truthy(change.at) ? ` at ${utc_minute(change.at)}` : '';
    out.push(`Changed at a supervisor's request: by ${by}${at}, from ${truthy(was.model) ? was.model : "the agent's default model"}`
      + `${truthy(was.effort) ? ` ${was.effort}` : ''}.`);
  }
  return out;
}

// The widths the work plan plugins keep a brief's parts within (Agent Tower's docs/protocol.md, "Plan files"), as
// characters: a plan written by hand is cut to them.
const BRIEF_WIDTHS = [['summary', 400], ['doing', 80], ['progress', 100], ['next', 60]];

/* The brief in the plan at `path`: a "brief:" line, then each of its summary and the parts of its status that is
   written, on a line of its own; none when the plan has no brief. */
function brief_lines(path) {
  let plan;
  try {
    plan = read_json(fspath(path));
  } catch (e) {
    if (readFailed(e)) return [];
    throw e;
  }
  const brief = isDict(plan) ? get(plan, 'brief') : null;
  if (!isDict(brief)) return [];
  const status = isDict(get(brief, 'status')) ? brief.status : {};
  const out = [];
  for (const [name, width] of BRIEF_WIDTHS) {
    const text = name === 'summary' ? get(brief, name) : get(status, name);
    if (typeof text === 'string' && strip(text)) out.push(`  ${name}: ${cpHead(words(text), width)}`);
  }
  return out.length ? ['brief:'].concat(out) : [];
}

/* The folder under projects/ where Claude Code keeps the conversations started in `cwd`: every character but an
   ASCII letter or digit turned into a hyphen. "" past 200 characters, where Claude Code adds a hash of its own
   (steward-relay.js filed_under). */
function project_folder(cwd) {
  const name = typeof cwd === 'string' ? cwd.replace(/[^a-zA-Z0-9]/gu, '-') : '';
  return name.length > 0 && name.length <= 200 ? name : '';
}

/* The newest transcript of `sid`, looked for first in the project folders of `cwds` (the folders its session
   records name), then in every project folder. */
const transcript = kw(['sid', 'cwds'], 1, function transcript(sid, cwds) {
  const found = [];
  for (const cwd of iterate(given(cwds, []))) {
    const name = project_folder(cwd);
    const file = name ? join(claude_dir(), 'projects', name, `${sid}.jsonl`) : '';
    try {
      found.push([getmtime(file), file]);
    } catch (e) {
      if (!(e && OS_ERROR_NAMES[e.code] !== undefined) && !(e && e.name === 'OSError')) throw e;
    }
  }
  if (found.length) {
    let best = found[0];
    for (const f of found.slice(1)) {
      if (f[0] > best[0] || (f[0] === best[0] && cmpStr(f[1], best[1]) > 0)) best = f;
    }
    return best[1];
  }
  const projects = join(claude_dir(), 'projects');
  const hits = globIn(projects, '', true).map((d) => join(d, `${sid}.jsonl`)).filter(lexists);
  if (!hits.length) return '';
  let best = hits[0];
  let bestAt = getmtime(best);
  for (const h of hits.slice(1)) {
    const at = getmtime(h);
    if (at > bestAt) {
      best = h;
      bestAt = at;
    }
  }
  return best;
});

/* A message the user typed, as opposed to a tool result or something the client added. */
function is_prompt(row) {
  if (get(row, 'type') !== 'user' || truthy(get(row, 'isMeta')) || truthy(get(row, 'isSidechain'))) return false;
  const content = getIn(row, 'message', 'content');
  if (typeof content === 'string') return Boolean(strip(content));
  const blocks = listed(content);
  return blocks.some((b) => isDict(b) && get(b, 'type') === 'text')
    && !blocks.some((b) => isDict(b) && get(b, 'type') === 'tool_result');
}

/* The words of a message's content: the string, or the text blocks of a list joined by line breaks. */
function content_text(content) {
  if (typeof content === 'string') return strip(content);
  return strip(listed(content).filter((b) => isDict(b) && get(b, 'type') === 'text')
    .map((b) => (truthy(get(b, 'text')) ? strAt(b, 'text') : '')).join('\n'));
}

/* Whether queued_command attachment `att` keeps a message the user typed while a turn ran. Claude Code keeps such a
   message where the model read it, with its content blocks as the prompt. One taken from the program's own input has
   rowSource "local"; one sent from Claude Code's panel, or by a Claude Code that writes no rowSource, has none and is of
   no origin or of kind human. Any other rowSource ("recorded": a task's notice the program wrote itself), a commandMode
   other than prompt, another session's message (of kind peer) and text added for the model only (isMeta) are not the
   user's. src/engines/claude/history.js sentWhileRunning() reads it the same way. */
function queued_typed(att) {
  const rowSource = get(att, 'rowSource');
  const mode = get(att, 'commandMode');
  if ((rowSource !== null && rowSource !== 'local') || (mode !== null && mode !== 'prompt') || truthy(get(att, 'isMeta'))) return false;
  const origin = get(att, 'origin');
  return origin === null || (isDict(origin) && get(origin, 'kind') === 'human');
}

/* The words of the message the user typed while a turn ran that `row` keeps (queued_typed()), "" for any other
   row. */
function queued_text(row) {
  const att = get(row, 'attachment');
  if (truthy(get(row, 'isSidechain')) || !isDict(att) || get(att, 'type') !== 'queued_command') return '';
  return queued_typed(att) ? content_text(get(att, 'prompt')) : '';
}

/* The text of what the conversation said after the user's last message, oldest part first. A message the user typed
   while a turn ran counts from where the model read it, as chat/src/host/reply-file.js counts it for another agent's
   conversation: what the conversation said before that is not part of the reply. */
function latest_reply(path) {
  const tail = open_tail(path);
  if (tail === null || tail === undefined) return '';
  const texts = [];
  for (const line of tail.lines(TAIL_BYTES)) {
    if (line.includes(TOOL_RESULT)) continue;
    let row;
    try {
      row = load_json(line);
    } catch (e) {
      if (e instanceof SyntaxError) continue;
      throw e;
    }
    if (!isDict(row)) continue;
    if (is_prompt(row) || truthy(queued_text(row))) break;
    if (get(row, 'type') === 'assistant' && !truthy(get(row, 'isSidechain'))) {
      const blocks = listed(getIn(row, 'message', 'content'));
      for (let i = blocks.length - 1; i >= 0; i -= 1) {
        const b = blocks[i];
        if (isDict(b) && get(b, 'type') === 'text' && strip(truthy(get(b, 'text')) ? strAt(b, 'text') : '')) {
          texts.push(strip(strAt(b, 'text')));
        }
      }
    }
  }
  const reply = texts.reverse().join('\n\n');
  return cpLen(reply) <= MAX_REPLY_CHARS ? reply : `...${cpTail(reply, MAX_REPLY_CHARS)}`;
}

/* What the user typed, on a row that is_prompt() accepts or that keeps a message typed while a turn ran
   (queued_text()). */
function prompt_text(row) {
  if (get(row, 'type') === 'attachment') return queued_text(row);
  return is_prompt(row) ? content_text(getIn(row, 'message', 'content')) : '';
}

/* The id and the time of the message `row` keeps. A queued_command attachment gives the message's own id
   (source_uuid), which a user record of the same message has as its uuid, and the time the message came; a user record
   gives its uuid and its time. */
function said_of(row) {
  const att = isDict(get(row, 'attachment')) ? row.attachment : {};
  const ident = truthy(get(att, 'source_uuid')) ? att.source_uuid : get(row, 'uuid');
  let at = '';
  if (truthy(get(att, 'timestamp'))) at = strAt(att, 'timestamp');
  else if (truthy(get(row, 'timestamp'))) at = strAt(row, 'timestamp');
  return [typeof ident === 'string' ? ident : '', cpHead(at, 19).replace(/T/g, ' ')];
}

/* The user's latest `limit` messages in a transcript, oldest first, as [time, text]. A message Claude Code kept
   twice, as two attachments or as one and a user record (said_of()), is listed once, where it came first; so is the
   same text twice running. */
const user_said = kw(['path', 'limit'], 1, function user_said(path, limit) {
  const most = given(limit, MAX_SAID);
  const tail = open_tail(path);
  if (tail === null || tail === undefined) return [];
  const out = [];
  const kept = {};
  for (const line of tail.lines(TAIL_BYTES)) {
    if (line.includes(TOOL_RESULT)) continue;
    let row;
    try {
      row = load_json(line);
    } catch (e) {
      if (e instanceof SyntaxError) continue;
      throw e;
    }
    if (!isDict(row) || truthy(get(row, 'isSidechain'))) continue;
    const text = past_notices(prompt_text(row));
    if (!truthy(text) || NOT_TYPED.some((s) => text.startsWith(s)) || is_message(text)) continue;
    const [ident, at] = said_of(row);
    if (own(kept, ident)) {
      /* list.remove(): the first entry equal to the one kept for this id. */
      const [was, wasText] = kept[ident];
      const i = out.findIndex(([a, t]) => a === was && t === wasText);
      if (i < 0) throw new ValueError('list.remove(x): x not in list');
      out.splice(i, 1);
    } else if (out.length && out[out.length - 1][1] === text) continue;
    out.push([at, text]);
    if (ident) kept[ident] = out[out.length - 1];
    if (typeof most !== 'number' && typeof most !== 'boolean') {
      throw new TypeError(`'>=' not supported between instances of 'int' and '${typeName(most)}'`);
    }
    if (out.length >= most) break;
  }
  return out.reverse();
});

/* The values of table `table`, a dict, as table.values() gives them. */
function valuesOf(table) {
  if (!isDict(table)) throw new AttributeError(`'${typeName(table)}' object has no attribute 'values'`);
  return Object.values(table);
}

const recorded_plan = kw(['directory', 'key', 'table'], 2, function recorded_plan(directory, key, table) {
  for (const entry of valuesOf(given(table, null) === null ? steward_table.read(directory) : table)) {
    if (!isDict(entry)) throw new TypeError(`'${typeName(entry)}' object is not subscriptable`);
    if (!own(entry, 'paths')) throw new KeyError(reprString('paths'));
    if (truthy(get(entry.paths, key))) return entry.paths[key];
  }
  return '';
});

function reply_file(plan) {
  let d;
  try {
    d = read_json(splitextRoot(plan) + REPLY_SUFFIX);
  } catch (e) {
    if (readFailed(e)) return [0, null];
    throw e;
  }
  const fmt = isDict(d) ? get(d, 'format') : null;
  if (!isDict(d) || typeof fmt !== 'number' || !Number.isInteger(fmt) || floatAt(d, 'format')) return [0, null];
  return [fmt, d];
}

/* The year, month, day, hour, minute and second of `secs` seconds past the epoch, as time.gmtime() gives them. */
function civil(secs) {
  const days = secs / 86400n;
  let rest = secs % 86400n;
  const z = days + 719468n;
  const era = (z >= 0n ? z : z - 146096n) / 146097n;
  const doe = z - era * 146097n;
  const yoe = (doe - doe / 1460n + doe / 36524n - doe / 146096n) / 365n;
  const doy = doe - (365n * yoe + yoe / 4n - yoe / 100n);
  const mp = (5n * doy + 2n) / 153n;
  const d = doy - (153n * mp + 2n) / 5n + 1n;
  const m = mp < 10n ? mp + 3n : mp - 9n;
  const y = yoe + era * 400n + (m <= 2n ? 1n : 0n);
  const hh = rest / 3600n;
  rest %= 3600n;
  return [y, m, d, hh, rest / 60n, rest % 60n];
}
// The C library's gmtime() fails for a year whose number less 1900 does not fit in an int; Windows' fails past 3000.
const MAX_YEAR = 2147483647n + 1900n;
const WINDOWS_MAX_SECONDS = 32535215999n;

function utc(ms) {
  if (typeof ms !== 'number' || ms <= 0) return '';
  const t = ms / 1000;
  /* gmtime() of a value that is no number, infinite or past time_t, or whose year is past the C library's. */
  if (!Number.isFinite(t) || Math.floor(t) >= 9223372036854775808) return '';
  const secs = BigInt(Math.floor(t));
  if (WINDOWS && secs > WINDOWS_MAX_SECONDS) return '';
  const [y, m, d, hh, mm, ss] = civil(secs);
  if (y > MAX_YEAR) return '';
  const two = (v) => String(v).padStart(2, '0');
  return `${y}-${two(m)}-${two(d)} ${two(hh)}:${two(mm)}:${two(ss)}`;
}

/* How the user's messages name the supervisor that sent `text`, or "" for a message the user typed. */
function sent_by(text) {
  const sender = steward_table.sender_of(text);
  if (truthy(sender)) return truthy(sender[1]) ? `"${pyStr(sender[1])}" (${pyStr(sender[0])})` : sender[0];
  const m = LEAD_MATCH.exec(lstrip(pyStr(truthy(text) ? text : '')));
  return m ? `"${m[1].split('"')[0]}"` : '';
}

/* [time, text] for each of the user's messages in `found`. */
function said_lines(found) {
  const out = [];
  for (const item of iterate(found)) {
    const [at, text] = unpack(item, 2);
    const sender = sent_by(text);
    const by = sender ? ` (sent by the supervisor ${sender}, not typed by the user there)` : '';
    out.push(`${truthy(at) ? `${pyStr(at)} UTC` : '(no time)'}${by}:`);
    out.push(`  ${(cpLen(text) <= MAX_SAID_CHARS ? text : `${cpHead(text, MAX_SAID_CHARS)}...`).split('\n').join('\n  ')}`);
  }
  return out.length ? out : [NOBODY_SAID];
}

/* What another agent's conversation is doing. A window lists a conversation it shows even once it has stopped with
   nothing unread, so such a one is idle rather than "idle, or not open in any window". */
function state_words(key) {
  const st = get(agent_states.read(), key);
  return truthy(st) || !agent_states.shown(key) ? agent_states.words(st) : 'idle';
}

/* `own_plan` is the plan of the conversation asking, used when `key` is that conversation and the table records no
   plan for it. */
const other_lines = kw(['key', 'directory', 'said', 'own_plan'], 3, function other_lines(key, directory, said, own_plan) {
  const ownPlan = given(own_plan, '');
  const table = steward_table.read(directory);
  const recorded = recorded_plan(directory, key, table);
  const plan = truthy(recorded) ? recorded : ownPlan;
  const [fmt, body] = truthy(plan) ? reply_file(plan) : [0, null];
  if (truthy(said)) {
    const found = fmt === REPLY_FORMAT ? listed(get(body, 'said'))
      .filter((x) => isDict(x) && typeof get(x, 'text') === 'string' && strip(x.text) && !is_message(x.text))
      .map((x) => [utc(get(x, 'at')), strip(x.text)]) : [];
    return said_lines(found);
  }
  const lines = [`source: ${steward_table.label_of(key)}`, title_line(plan, table, key), `state: ${state_words(key)}`]
    .concat(model_lines(plan), truthy(plan) ? brief_lines(plan) : [], ['plan:']);
  const rows = truthy(plan) ? plan_lines(plan)
    : ['(where its plan is was not recorded; the Supervisor panel records it when the conversation is ticked)'];
  for (const line of rows) lines.push(`  ${line}`);
  lines.push('latest reply:');
  if (fmt > REPLY_FORMAT) {
    lines.push(`(written by a later version of ${steward_table.label_of(key)}, which this script does not read)`);
  } else {
    const reply = fmt === REPLY_FORMAT ? get(body, 'reply') : '';
    lines.push(typeof reply === 'string' && strip(reply) ? strip(reply) : '(none found)');
  }
  return lines;
});

/* The text a supervisor gets about conversation `key` (another agent's key or a Claude Code session id). `data` is
   the plugin data directory a Claude Code script was given. The table is read from steward_table.supervisors_dir(data)
   and a Claude Code conversation's plan is where the table recorded it, else in steward_table.claude_plans(data).
   `caller` is the key of the conversation asking, "" when it is not known. `own` is the folder of its agent's plans,
   given by a script that another agent's conversation runs: when `key` is that conversation itself, which the table
   records no plan for because no supervisor manages a supervisor, its plan there is read instead. Nothing else
   shown depends on `caller`. */
const peek = kw(['caller', 'key', 'said', 'data', 'own'], 2, function peek(caller, key, said, data, ownDir) {
  const asked = given(said, false);
  const dataDir = given(data, null);
  const plans = given(ownDir, null);
  const k = typeof key === 'string' ? steward_table.managed_id(key) : '';
  if (!k) {
    const named = typeof key === 'string' && key ? key : pyRepr(given(key, null));
    return `Not done: ${named} is neither a Claude Code session id nor a key "<source id>:<session id>".`;
  }
  const directory = steward_table.supervisors_dir(dataDir);
  if (steward_table.is_other(k)) {
    const mine = truthy(plans) && typeof caller === 'string' && k === steward_table.managed_id(caller);
    return other_lines(k, directory, asked, mine ? join(plans, `${steward_table.parse(k)[1]}.json`) : '').join('\n');
  }
  const records = records_of(k);
  const path = transcript(k, records.map((r) => r[2]));
  if (truthy(asked)) return said_lines(path ? user_said(path) : []).join('\n');
  const table = steward_table.read(directory);
  const plan = steward_table.plan_path(table, k, steward_table.claude_plans(dataDir));
  const lines = [title_line(plan, table, k), `state: ${state_of(k, records)}`].concat(model_lines(plan), brief_lines(plan), ['plan:']);
  for (const line of plan_lines(plan)) lines.push(`  ${line}`);
  const reply = path ? latest_reply(path) : '';
  lines.push('latest reply:', reply || '(none found)');
  return lines.join('\n');
});

module.exports = {
  TAIL_BYTES, MAX_REPLY_CHARS, MAX_SAID, MAX_SAID_CHARS, NOT_TYPED, STATE_WORDS, TOOL_RESULT, LEAD_LINE, REPLY_SUFFIX,
  REPLY_FORMAT, NOBODY_SAID, claude_dir, records_of, state_of, plan_lines, title_line, model_lines, BRIEF_WIDTHS,
  brief_lines, project_folder, transcript, is_prompt, content_text, queued_typed, queued_text, latest_reply, prompt_text,
  said_of, user_said, recorded_plan, reply_file, utc, sent_by, said_lines, state_words, other_lines, peek,
};
