// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/scheduling.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * A model's requests about Agent Tower's scheduled tasks: make one that sends a prompt at the times it names (create), to
 * this conversation, to another (`to`) or to a new one it starts each time (`new_in`), list the ones this conversation
 * made or that send to it (list), change one (update) or delete one (delete: one this conversation made is removed; one
 * that only sends to it is paused, and the user asked whether to delete it). The Codex plugin's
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
 * What a task may be is the host's to decide: it sends its prompt to a conversation the host finds, or to a new one in a
 * folder the user trusts, waits for the user's approval in Agent Tower before it ever runs, runs at most every five
 * minutes, ends after seven days unless expires_in_days says otherwise, and a conversation has at most five that may
 * still run. describe() puts the answer in the words the model is given.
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
const { json_dumps, json_loads, os_path, is_os_error, oserror, sleep, is_object: isDict, hex,
  repr_str: strRepr, float_repr } = require('./pycompat');
const { isdir, islink, normpath } = os_path;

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
  + 'it; say so in your reply. The list of this conversation\'s tasks says whether they have: list them to find out, and do not '
  + 'ask the user.';
const DONE = ['submitted', 'changed', 'listed', 'stopped', 'deleted'];
/* When a command task's result wakes its conversation, as a list says it. */
const WAKES = { failure: 'when it fails', output: 'when it prints something', always: 'every time' };
/* What a list says that delete does, under the tasks. */
const DELETE_DOES = 'delete removes a task made by this conversation; any other it pauses, and Agent Tower asks the user whether to delete it.';

const WIN = process.platform === 'win32';

/* The errors Python raised by these names where JavaScript has no class of its own for them. */
class AttributeError extends Error {
  constructor(message) { super(message); this.name = 'AttributeError'; }
}
class UnicodeEncodeError extends Error {
  constructor(message) { super(message); this.name = 'UnicodeEncodeError'; }
}

/* ── Python's reading of a value from JSON ── */

/* dict.get(key): the value, or null when `d` has no such key of its own. */
const get = (d, key) => (Object.prototype.hasOwnProperty.call(d, key) ? d[key] : null);

/* Python's truth value: None, False, 0, "" and an empty list or dict are false; NaN is true. Unlike pycompat's
   truthy, any object but a list counts by its own keys (a PyFloat is true, an empty Set false) and a bigint is true. */
function truthy(v) {
  if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}
/* `a or b`. */
const or = (a, b) => (truthy(a) ? a : b);

/* The name of the Python type a value read from JSON had (a whole number is taken for an int). Unlike pycompat's
   type_name, a bigint, a PyFloat, a function or a symbol is a dict here. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (typeof v === 'string') return 'str';
  return Array.isArray(v) ? 'list' : 'dict';
}

/* str() of a number read from JSON. The numbers come from the host's answer (request()'s callers give it `op` only as
   one of OPS), which the host writes with JSON.stringify: a whole number below 1e21 in full, which Python reads as an
   int, and anything else in the form Python reads as a float (1e+21, 0.5). */
const numberStr = (n) => (Number.isInteger(n) && Math.abs(n) < 1e21 ? String(n) : float_repr(n));

/* repr() of a value read from JSON. Unlike pycompat's py_repr, a whole number from 1e21 up is written as a float
   (numberStr() above), and a PyFloat, a bigint or any object but a list as a dict of its own keys. */
function pyRepr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return numberStr(v);
  if (typeof v === 'string') return strRepr(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  return `{${Object.keys(v).map((k) => `${strRepr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
}
/* str() of a value read from JSON, as "%s" writes it: a str as it is, anything else as pyRepr() above writes it. */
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

/* ── Paths as os.path gives them (posixpath, or ntpath on Windows) ── */

/* os.path.join(a, *parts) and os.path.dirname(p). */
const { join: pjoin, dirname: pdirname } = os_path;

/* os.path.abspath(p). Not shared through pycompat: each module's abspath() takes a relative path, Windows or a value
   that is not a str its own way. */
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
    return pjoin(env.HOMEDRIVE || '', env.HOMEPATH);
  }
  const home = env.HOME !== undefined ? env.HOME : os.userInfo().homedir;
  return home.replace(/\/+$/, '') || '/';
}

/* An error of the file system, which Python raised as OSError. */
const isOSError = is_os_error;

/* OSError.strerror of the error Python raised for `e`, or its str() when it has none. */
function strerror(e) {
  const got = oserror(e);
  return got.strerror || got.message;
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

/* Windows refuses a rename over a file while another process has it open, as an antivirus or the search indexer does for
   a moment right after a write. There a refused rename is tried again after each wait of RENAME_WAITS_MS before its
   error is thrown. */
const RENAME_BUSY = ['EPERM', 'EACCES', 'EBUSY'];
const RENAME_WAITS_MS = [10, 20, 40, 60, 80];
function renameOver(tmp, p) {
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, p);
      return;
    } catch (e) {
      if (process.platform !== 'win32' || !e || !RENAME_BUSY.includes(e.code) || i >= RENAME_WAITS_MS.length) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RENAME_WAITS_MS[i]);
    }
  }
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
    renameOver(tmp, p);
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
 * "deleted", "stopped" or "refused" from the host; "untaken", "unclear" or "failed" from here) and "reason". A "stopped"
 * answer says in "waitsForUser" whether the task now waits for the user to delete it or keep it; an earlier host's says
 * nothing of it.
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

/* One task of a list, as a line and its prompt on the next: its number first (#3, as the Scheduled tasks view shows it,
   for a task that holds one), its name, its id and revision. Its state starts with whether the user approved it:
   approved, waiting for their approval, or the approval's state, such as rejected, after the task's own. Where it sends
   comes before who made it, from a host that says it. */
function taskLine(t) {
  const n = get(t, 'number');
  const num = Number.isSafeInteger(n) && n > 0 ? `#${n} ` : '';
  const bits = [`${num}${pyStr(or(get(t, 'name'), '(no name)'))} (id ${pyStr(get(t, 'id'))}, revision ${pyStr(get(t, 'revision'))})`];
  let state = or(get(t, 'status'), 'active');
  if (get(t, 'approval') !== 'approved') {
    state = state === 'pending' || get(t, 'approval') === 'pending' ? 'waiting for the user\'s approval' : `${pyStr(state)}, ${pyStr(get(t, 'approval'))}`;
  } else if (state === 'paused' && get(t, 'pausedReason') === 'model') {
    state = 'approved, paused at this conversation\'s request until the user deletes it or keeps it';
  } else if (state === 'paused' && truthy(get(t, 'pausedReason'))) {
    state = `approved, paused: ${pyStr(get(t, 'pausedReason'))}`;
  } else if (typeof state === 'string') {
    state = `approved, ${state}`;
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
  /* A task that runs a command: what it runs and where, who wrote it, when its result wakes, and its latest result. */
  const command = get(t, 'kind') === 'command';
  if (command) {
    bits.push(`runs ${pyStr(or(get(t, 'command'), ''))} in ${pyStr(or(get(t, 'cwd'), ''))} (written by ${pyStr(or(get(t, 'madeCommand'), 'the user'))}), `
      + `waking ${pyStr(get(t, 'sendsTo') ? 'it' : 'nobody')} ${pyStr(WAKES[get(t, 'wakeWhen')] || 'when it fails')}`);
    if (truthy(get(t, 'again'))) bits.push(pyStr(t.again));
    const r = get(t, 'lastResult');
    if (isDict(r)) {
      const code = get(r, 'exitCode');
      bits.push(`last result ${pyStr(or(get(r, 'outcome'), ''))}${Number.isInteger(code) ? `, exit code ${code}` : ''}${truthy(get(r, 'log')) ? `, log ${pyStr(r.log)}` : ''}${truthy(get(r, 'wake')) ? `, its result ${pyStr(r.wake)}` : ''}`);
    }
  }
  if (truthy(get(t, 'sendsTo'))) bits.push(`${command ? 'its result goes to' : 'sends to'} ${pyStr(t.sendsTo)}`);
  bits.push(`made by ${pyStr(or(get(t, 'madeBy'), 'the user'))}`);
  bits.forEach((b, i) => { if (typeof b !== 'string') throw new TypeError(`sequence item ${i}: expected str instance, ${typeName(b)} found`); });
  return `- ${bits.join('; ')}\n  ${command ? 'message before the result' : 'prompt'}: ${pySplit(pyStr(or(get(t, 'prompt'), ''))).join(' ')}`;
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
  if (outcome === 'deleted') return `Deleted: the task (id ${id()}) was made by this conversation, so it is removed with its runs and does not run again.`;
  if (outcome === 'stopped' && get(r, 'waitsForUser') === true) {
    return `Paused: the task (id ${id()}) was not made by this conversation, so it is paused rather than deleted. Agent Tower asks `
      + 'the user in a notification whether to delete it or keep it; do not ask the user again.';
  }
  if (outcome === 'stopped' && get(r, 'waitsForUser') === false) {
    return `Not changed: the task (id ${id()}) is ${pyStr(or(get(r, 'status'), 'not active'))} and does not run now; it stays in the `
      + 'Scheduled tasks view, where the user can delete it.';
  }
  if (outcome === 'stopped') {
    return `Stopped: the task (id ${id()}) is paused and runs no more; it stays in the Scheduled tasks view, where the user `
      + 'can resume or delete it.';
  }
  if (outcome === 'listed') {
    const tasks = pyIter(or(get(r, 'tasks'), [])).filter(isDict);
    if (!tasks.length) return 'No scheduled task was made by this conversation or sends to it.';
    return ['Scheduled tasks made by this conversation or sending to it:', ...tasks.map(taskLine), DELETE_DOES].join('\n');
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
