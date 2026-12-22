// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/scheduling.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * A model's requests about Agent Tower's scheduled tasks: make one that sends a prompt to this conversation at the times
 * it names (create), list this conversation's (list), change one (update) or stop one (delete). The Codex plugin's
 * schedule_* tools, the OpenCode plugin's and Claude Code's schedule-task.js call request() with the tool's parameters as
 * the model gave them; Agent Tower's conversation host carries the request out (its src/agent-host/schedule-requests.js),
 * once it has found that very call in the conversation the request names, so a request in another conversation's name
 * is refused there. Nothing here writes a task.
 *
 * A request is one file in the host's folder, <AGENT_TOWER_HOST_HOME, else ~/.agent-tower>/schedules/requests/:
 *
 *   <id>.json          {"format": 1, "id", "op", "caller", "via", "call", "at", "zone"}
 *   <id>.result.json   the host's answer, which request() reads and removes
 *
 * `caller` is the conversation's key in the host, <engine>:<session id> (caller_key()); `via` "tool" or "command";
 * `call` the parameters, unchanged, which the host compares with the call it finds; `zone` the reader's time zone as the
 * extension wrote it for the plugin, for a create that names none. The host takes a request by renaming it; one not taken
 * within `wait` seconds is withdrawn ("untaken"), and one taken but not answered within `claimed_wait` is "unclear".
 *
 * What a task may be is the host's to decide: it sends its prompt to this conversation only, waits for the user's
 * approval in Agent Tower before it ever runs, runs at most every five minutes, ends after seven days unless
 * expires_in_days says otherwise, and a conversation has at most five that may still run. describe() puts the answer in
 * the words the model is given.
 *
 * The tools are offered only while the plugin's config.json says scheduleTools is true (on(), from Agent Tower's token
 * mode and its scheduled-tasks switch); request() refuses while it is not.
 *
 * request()'s keyword arguments are the keys of an options object given last: request(op, caller, call, { via, zone,
 * wait, claimed_wait, env }). base_dir() and requests_dir() take `env` as their one argument, as request() gives it.
 * The values come from JSON, so the helpers below give Python's reading of them: its truth value, str() and repr()
 * where they go into the words, its whitespace where a prompt is split, its errors where Python raised one.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { json_dumps, json_loads, sleep } = require('./pycompat');

const FORMAT = 1;
const OPS = Object.freeze(['create', 'list', 'update', 'delete']);
const SETTING = 'scheduleTools';
const WAIT = 20.0;
const CLAIMED_WAIT = 20.0;
const POLL = 0.2;
/* The engines of the source ids the plugins name their conversations with (plan_agent.SOURCE_ID). */
const ENGINES = {
  'claude-code': 'claude', codex: 'codex', opencode: 'opencode', 'opencode-plus': 'opencode',
  antigravity: 'antigravity',
};
const OFF = 'Not done: the scheduled-task tools are off. Agent Tower offers them with scheduled tasks on and its token mode '
  + 'at All features, or at Custom with agentTower.chat.scheduleTools on.';
const UNTAKEN = 'Not done: Agent Tower\'s background process did not take the request within %d seconds. Scheduled tasks run in '
  + 'the background process, which runs while agentTower.chat.runInBackground is on.';
const UNCLEAR = 'Unclear whether it was done: the background process took the request but gave no answer within %d seconds.';
const APPROVAL = 'It does not run until the user approves it in Agent Tower\'s Scheduled tasks view, where they may also reject '
  + 'it; say so in your reply.';
const DONE = ['submitted', 'changed', 'listed', 'stopped'];

const WIN = process.platform === 'win32';

/* The errors Python raised by these names where JavaScript has no class of its own for them. */
class AttributeError extends Error {
  constructor(message) { super(message); this.name = 'AttributeError'; }
}
class UnicodeEncodeError extends Error {
  constructor(message) { super(message); this.name = 'UnicodeEncodeError'; }
}

/* ── Python's reading of a value from JSON ── */

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/* dict.get(key): the value, or null when `d` has no such key of its own. */
const get = (d, key) => (Object.prototype.hasOwnProperty.call(d, key) ? d[key] : null);

/* Python's truth value: None, False, 0, "" and an empty list or dict are false; NaN is true. */
function truthy(v) {
  if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* The name of the Python type a value read from JSON had (a whole number is taken for an int). */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'string') return 'str';
  return Array.isArray(v) ? 'list' : 'dict';
}

const hex = (n, width) => n.toString(16).padStart(width, '0');

/* Python's repr of float `n`: the shortest form that reads back as `n`, ".0" on a whole one, Python's exponent form. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  const abs = Math.abs(n);
  if (abs >= 1e16 || abs < 1e-4) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const s = String(n);
  return /[.e]/.test(s) ? s : `${s}.0`;
}
/* str() of a number read from JSON: an int when it is whole, else a float (pycompat's json_dumps draws the same line). */
const numberStr = (n) => (Number.isInteger(n) && Math.abs(n) < 1e16 ? String(n) : floatRepr(n));

/* The characters str.isprintable() is false for past ASCII: categories C* and Z* but the space. */
const UNPRINTABLE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]$/u;
/* repr() of str `s`: single quotes unless it holds one and no double quote; the escapes Python writes. */
function strRepr(s) {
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
/* repr() of a value read from JSON. */
function pyRepr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return numberStr(v);
  if (typeof v === 'string') return strRepr(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  return `{${Object.keys(v).map((k) => `${strRepr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
}
/* str() of a value read from JSON, as "%s" writes it. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* "%d" of a number: its integer part. */
function pctD(v) {
  if (typeof v === 'boolean') return v ? '1' : '0';
  return BigInt(Math.trunc(Number(v))).toString();
}

/* The characters str.isspace() is true for. */
const SPACE = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const IS_SPACE = new RegExp(`^[${SPACE}]$`, 'u');
const SPACE_RUN = new RegExp(`[${SPACE}]+`, 'u');
/* str.split() with no separator: the runs of characters between whitespace. */
const pySplit = (s) => s.split(SPACE_RUN).filter((x) => x !== '');

/* Iterating a value read from JSON, as a for loop over it does in Python. */
function pyIter(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') return [...v];
  if (isDict(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/* ── Paths as os.path gives them (posixpath, or Node's own on Windows, where os.path is ntpath) ── */

/* os.path.join(a, *parts). */
function pjoin(a, ...parts) {
  if (WIN) return path.join(a, ...parts);
  let out = a;
  for (const b of parts) {
    if (b.startsWith('/')) out = b;
    else if (!out || out.endsWith('/')) out += b;
    else out += `/${b}`;
  }
  return out;
}

/* os.path.dirname(p). */
function pdirname(p) {
  if (WIN) return path.dirname(p);
  let head = p.slice(0, p.lastIndexOf('/') + 1);
  if (head && head !== '/'.repeat(head.length)) head = head.replace(/\/+$/, '');
  return head;
}

/* os.path.normpath(p): POSIX keeps two leading slashes, but not one or three. */
function normpath(p) {
  if (p === '') return '.';
  let initial = p.startsWith('/') ? 1 : 0;
  if (initial && p.startsWith('//') && !p.startsWith('///')) initial = 2;
  const comps = [];
  for (const comp of p.split('/')) {
    if (comp === '' || comp === '.') continue;
    if (comp !== '..' || (!initial && !comps.length) || (comps.length && comps[comps.length - 1] === '..')) comps.push(comp);
    else if (comps.length) comps.pop();
  }
  return '/'.repeat(initial) + comps.join('/') || '.';
}

/* os.path.abspath(p). */
function abspath(p) {
  if (WIN) return path.resolve(p);
  return normpath(p.startsWith('/') ? p : pjoin(process.cwd(), p));
}

/* os.path.expanduser("~"): HOME when it is set (USERPROFILE, else HOMEDRIVE and HOMEPATH, on Windows), else the
   account's home folder; its trailing slashes taken off, "/" when nothing is left. */
function homeDir() {
  const env = process.env;
  if (WIN) {
    if (env.USERPROFILE !== undefined) return env.USERPROFILE;
    if (env.HOMEPATH === undefined) return '~';
    return path.join(env.HOMEDRIVE || '', env.HOMEPATH);
  }
  const home = env.HOME !== undefined ? env.HOME : os.userInfo().homedir;
  return home.replace(/\/+$/, '') || '/';
}

function islink(p) {
  try { return fs.lstatSync(p).isSymbolicLink(); } catch (_) { return false; }
}
function isdir(p) {
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

/* An error of the file system, which Python raised as OSError. */
const isOSError = (e) => !!e && typeof e.code === 'string' && typeof e.errno === 'number';

/* The C library's words for an error code, which Python gives as OSError.strerror. */
const STRERROR = {
  EPERM: 'Operation not permitted', ENOENT: 'No such file or directory', EINTR: 'Interrupted system call',
  EIO: 'Input/output error', ENXIO: 'No such device or address', EBADF: 'Bad file descriptor',
  EAGAIN: 'Resource temporarily unavailable', ENOMEM: 'Cannot allocate memory', EACCES: 'Permission denied',
  EFAULT: 'Bad address', EBUSY: 'Device or resource busy', EEXIST: 'File exists', EXDEV: 'Invalid cross-device link',
  ENODEV: 'No such device', ENOTDIR: 'Not a directory', EISDIR: 'Is a directory', EINVAL: 'Invalid argument',
  ENFILE: 'Too many open files in system', EMFILE: 'Too many open files', ETXTBSY: 'Text file busy',
  EFBIG: 'File too large', ENOSPC: 'No space left on device', EROFS: 'Read-only file system', EMLINK: 'Too many links',
  ENAMETOOLONG: 'File name too long', ENOTEMPTY: 'Directory not empty', ELOOP: 'Too many levels of symbolic links',
  EOVERFLOW: 'Value too large for defined data type', ESTALE: 'Stale file handle', EDQUOT: 'Disk quota exceeded',
  ENOTSUP: 'Operation not supported', EOPNOTSUPP: 'Operation not supported',
};
/* Where macOS's C library words them differently. */
const STRERROR_DARWIN = {
  ENXIO: 'Device not configured', EBUSY: 'Resource busy', EXDEV: 'Cross-device link', ENODEV: 'Operation not supported by device',
  EOVERFLOW: 'Value too large to be stored in data type', ESTALE: 'Stale NFS file handle', EDQUOT: 'Disc quota exceeded',
  EOPNOTSUPP: 'Operation not supported on socket',
};
function strerror(e) {
  const darwin = process.platform === 'darwin' ? STRERROR_DARWIN[e.code] : undefined;
  return darwin || STRERROR[e.code] || e.code;
}

/* ── The module ── */

function base_dir(env = null) {
  const e = env === null || env === undefined ? process.env : env;
  const given = or(get(e, 'AGENT_TOWER_HOST_HOME'), '');
  if (given && typeof given !== 'string') throw new TypeError(`expected str, bytes or os.PathLike object, not ${typeName(given)}`);
  return given ? abspath(given) : pjoin(homeDir(), '.agent-tower');
}

function requests_dir(env = null) {
  return pjoin(base_dir(env), 'schedules', 'requests');
}

/* The host's key for conversation `session` of `source_id`, or "" when either is not one. */
function caller_key(source_id, session) {
  const id = or(source_id, '');
  if (typeof id === 'object') throw new TypeError(`unhashable type: '${typeName(id)}'`);
  const engine = typeof id === 'string' && Object.prototype.hasOwnProperty.call(ENGINES, id) ? ENGINES[id] : null;
  const s = typeof session === 'string' ? session : '';
  const chars = [...s];
  if (!engine || !s || chars.length > 200 || chars.some((c) => IS_SPACE.test(c) || c === ':')) return '';
  return `${engine}:${engine === 'claude' ? s.toLowerCase() : s}`;
}

/* Whether the tools are offered, from plan_common.settings() of the plugin's data directory. */
function on(settings) {
  return isDict(settings) && get(settings, SETTING) === true;
}

/* Makes `p`, its parent and the host's folder above them 0700 if they are not there; false when one is a link or not
   a folder. */
function privateDir(p) {
  for (const d of [pdirname(pdirname(p)), pdirname(p), p]) {
    try {
      fs.mkdirSync(d, { mode: 0o700 });
    } catch (e) {
      if (!isOSError(e)) throw e;
      if (e.code !== 'EEXIST') return false;
    }
    if (islink(d) || !isdir(d)) return false;
  }
  return true;
}

/* The error Python's UTF-8 codec raises for `text` when it holds a lone surrogate (the first run of them), or null. */
function surrogateError(text) {
  const chars = [...text];
  const lone = (ch) => { const c = ch.codePointAt(0); return c >= 0xd800 && c <= 0xdfff; };
  for (let i = 0; i < chars.length; i += 1) {
    if (!lone(chars[i])) continue;
    let end = i + 1;
    while (end < chars.length && lone(chars[end])) end += 1;
    return new UnicodeEncodeError(end === i + 1
      ? `'utf-8' codec can't encode character '\\u${hex(chars[i].codePointAt(0), 4)}' in position ${i}: surrogates not allowed`
      : `'utf-8' codec can't encode characters in position ${i}-${end - 1}: surrogates not allowed`);
  }
  return null;
}

/* Writes `text` to `p` whole: into a file of its own made beside it, then renamed over it. */
function writeFile(p, text) {
  const tmp = `${p}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  const c = fs.constants;
  const fd = fs.openSync(tmp, c.O_WRONLY | c.O_CREAT | c.O_EXCL | (c.O_NOFOLLOW || 0), 0o600);
  try {
    try {
      const bad = surrogateError(text);
      if (bad) throw bad;
      fs.writeFileSync(fd, text, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* not there */ }
    throw e;
  }
}

/* Strict UTF-8 that keeps a byte order mark, which JSON then refuses, as Python's open(encoding="utf-8") and json do. */
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* The host's answer in `p`, removed once read; null while there is none that reads as JSON. */
function readAnswer(p) {
  let got;
  try {
    got = json_loads(UTF8.decode(fs.readFileSync(p)));
  } catch (_) {
    return null;
  }
  try { fs.unlinkSync(p); } catch (_) { /* already gone */ }
  return isDict(got) ? got : { outcome: '', reason: 'the answer was not an object' };
}

/**
 * Writes the request and waits for the host's answer: an object with "outcome" ("submitted", "changed", "listed",
 * "stopped" or "refused" from the host; "untaken", "unclear" or "failed" from here) and "reason".
 */
function request(op, caller, call, { via = 'tool', zone = '', wait = WAIT, claimed_wait = CLAIMED_WAIT, env = null } = {}) {
  if (!OPS.includes(op)) return { outcome: 'refused', reason: `there is no ${pyRepr(op)}; use create, list, update or delete` };
  if (!truthy(caller)) return { outcome: 'refused', reason: 'this was not run from a conversation Agent Tower knows' };
  if (!isDict(call)) return { outcome: 'refused', reason: 'the parameters are not an object' };
  const folder = requests_dir(env);
  if (!privateDir(folder)) return { outcome: 'failed', reason: `${folder} cannot be used` };
  const rid = crypto.randomUUID();
  const req = { format: FORMAT, id: rid, op, caller, via, call, at: Math.trunc(Date.now()), zone: or(zone, '') };
  const file = pjoin(folder, `${rid}.json`);
  const result = pjoin(folder, `${rid}.result.json`);
  try {
    writeFile(file, json_dumps(req, { ensure_ascii: false }));
  } catch (e) {
    if (!isOSError(e)) throw e;
    return { outcome: 'failed', reason: `the request could not be written (${strerror(e)})` };
  }
  const now = () => Date.now() / 1000;
  const end = now() + wait;
  let taken = null;
  for (;;) {
    const got = readAnswer(result);
    if (got !== null) return got;
    const t = now();
    if (taken === null && !fs.existsSync(file)) taken = t;
    if (taken !== null && t >= taken + claimed_wait) return { outcome: 'unclear', reason: UNCLEAR.replace('%d', pctD(claimed_wait)) };
    if (taken === null && t >= end) {
      try {
        fs.unlinkSync(file);
        return { outcome: 'untaken', reason: UNTAKEN.replace('%d', pctD(wait)) };
      } catch (e) {
        if (!isOSError(e)) throw e;
        taken = t;
        continue;
      }
    }
    sleep(POLL);
  }
}

/* One task of a list, as a line and its prompt on the next. */
function taskLine(t) {
  const bits = [`${pyStr(or(get(t, 'name'), '(no name)'))} (id ${pyStr(get(t, 'id'))}, revision ${pyStr(get(t, 'revision'))})`];
  let state = or(get(t, 'status'), 'active');
  if (get(t, 'approval') !== 'approved') {
    state = state === 'pending' || get(t, 'approval') === 'pending' ? 'waiting for the user\'s approval' : `${pyStr(state)}, ${pyStr(get(t, 'approval'))}`;
  } else if (state === 'paused' && truthy(get(t, 'pausedReason'))) {
    state = `paused: ${pyStr(get(t, 'pausedReason'))}`;
  }
  bits.push(state);
  bits.push(`${pyStr(or(get(t, 'schedule'), ''))} in ${pyStr(or(get(t, 'tz'), 'UTC'))}`);
  if (truthy(get(t, 'next'))) bits.push(`next ${pyStr(t.next)}`);
  if (truthy(get(t, 'expiresAt'))) bits.push(`ends ${pyStr(t.expiresAt)}`);
  if (truthy(get(t, 'lastRun'))) {
    const last = t.lastRun;
    if (!isDict(last)) throw new AttributeError(`'${typeName(last)}' object has no attribute 'get'`);
    bits.push(`last run ${pyStr(get(last, 'outcome'))} at ${pyStr(get(last, 'at'))}`);
  }
  bits.push(`made by ${pyStr(or(get(t, 'madeBy'), 'the user'))}`);
  bits.forEach((b, i) => { if (typeof b !== 'string') throw new TypeError(`sequence item ${i}: expected str instance, ${typeName(b)} found`); });
  return `- ${bits.join('; ')}\n  prompt: ${pySplit(pyStr(or(get(t, 'prompt'), ''))).join(' ')}`;
}

/* `result` of request() in the words the model is given. */
function describe(result, op) {
  const r = isDict(result) ? result : {};
  const outcome = pyStr(or(get(r, 'outcome'), ''));
  const reason = pyStr(or(get(r, 'reason'), ''));
  const name = () => pyStr(or(get(r, 'name'), ''));
  const id = () => pyStr(or(get(r, 'id'), ''));
  if (outcome === 'submitted' && op === 'create') return `Submitted: the task "${name()}" (id ${id()}). ${APPROVAL}`;
  if (outcome === 'submitted') return `Submitted: the change to "${name()}" (id ${id()}) is revision ${pyStr(get(r, 'revision'))}. ${APPROVAL}`;
  if (outcome === 'changed') return `Changed: "${name()}" (id ${id()}). Its schedule and prompt are as they were, so it needs no new approval.`;
  if (outcome === 'stopped') {
    return `Stopped: the task (id ${id()}) is paused and runs no more; it stays in the Scheduled tasks view, where the user `
      + 'can resume or delete it.';
  }
  if (outcome === 'listed') {
    const tasks = pyIter(or(get(r, 'tasks'), [])).filter(isDict);
    if (!tasks.length) return 'No scheduled task was made by this conversation or sends to it.';
    return ['Scheduled tasks made by this conversation or sending to it:', ...tasks.map(taskLine)].join('\n');
  }
  if (outcome === 'unclear') return reason;
  return `Not done: ${reason ? `${reason.replace(/\.+$/, '')}.` : outcome || 'no answer'}`;
}

function succeeded(result) {
  return isDict(result) && DONE.includes(get(result, 'outcome'));
}

module.exports = {
  FORMAT, OPS, SETTING, WAIT, CLAIMED_WAIT, POLL, ENGINES, OFF, UNTAKEN, UNCLEAR, APPROVAL,
  base_dir, requests_dir, caller_key, on, request, describe, succeeded,
};
