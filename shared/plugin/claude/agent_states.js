// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/agent_states.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * What other agents' conversations are doing, as steward.js and steward-peek.js report it: the attention files every VS
 * Code window with Agent Tower writes in the shared folder (Agent Tower's docs/protocol.md, "Notifications"), read the
 * same way as in the extension's src/agent-states.js.
 *
 * A window lists its sources' running conversations there, leaving out stopped ones whose reply has been read. A
 * conversation whose agent goes on in Agent Tower's conversation host with no window showing it, as after its tab
 * closed, is in no window's file: the host's state file says what it does (in_host(), hosted()), and read() takes it
 * from there. A conversation that neither lists is stopped, or no window has it open and its agent does not run in the
 * host.
 *
 * For what stopped a supervisor's conversations since its previous turn (steward.js), it also gives what that state
 * file says the host stopped as it took over from an earlier build (stopped_earlier()), when that host started
 * (host_started()) and when this machine started (boot_at()). For the line of a conversation that asked for scheduled
 * tasks, it counts those that wait for the user's approval, from the host's task files (approvals_waiting()).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const { PyFloat, py_float, py_str, match, os_path } = require('./pycompat');
const { normpath } = os_path;
const { alive } = require('./proc_alive');
const source_ids = require('./source_ids');
const steward_table = require('./steward_table');

const ATTENTION_DIR = 'attention';
const FORMAT = 1;
const STALE_SECONDS = 60;
const MAX_ITEMS = 200;
const MAX_TOOL = 80;
/* Ends in $, which in Python's re also matches before a newline that ends the text: applied through matchEnd(). */
const WINDOW = /^[0-9a-z]+-[0-9a-f]{8}\.json$/;
const RANK = { waiting: 0, working: 1, background: 2, stopped: 3 };
const OF_STATE = { prompt: 'waiting', working: 'working', unread: 'stopped', idle: 'stopped' };
const KINDS = ['permission', 'question', 'plan', 'choice', 'planQuestion'];

/* The characters Python's str.split() splits at: JavaScript's \s has U+FEFF and lacks U+001C to U+001F and U+0085. */
const SPACES = /[\t\n\u000b\u000c\r\u001c-\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/u;
/* Strict UTF-8 that keeps a byte order mark, as Python's open(encoding="utf-8") reads: a file that is not UTF-8, or
   starts with a mark, does not parse. */
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

class KeyError extends Error {
  constructor(key) {
    super(`'${key}'`);
    this.name = 'KeyError';
  }
}

class AttributeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AttributeError';
  }
}

const own = (d, k) => Object.prototype.hasOwnProperty.call(d, k);

/* A JSON object, Python's dict: any object but a list or a PyFloat (a Set, an Error too), where pycompat's is_dict
   takes only a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof PyFloat);

/* Python's isinstance(v, (int, float)) and not isinstance(v, bool): load() gives a float as a PyFloat. */
const isNumber = (v) => typeof v === 'number' || v instanceof PyFloat;

/* Python's v == 1 for a value read from JSON: True and 1.0 are equal to it. */
const isOne = (v) => v === 1 || v === true || (v instanceof PyFloat && v.value === 1);

/* Python's bool(v). Unlike pycompat's truthy, an object other than a list or a PyFloat counts by its own keys (an
   empty Set or an Error is false) and a bigint is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string' || Array.isArray(v)) return v.length > 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === 'object') return Object.keys(v).length > 0;
  return true;
}

/* The name of Python's type for a value read from JSON. Unlike pycompat's type_name, a bigint, a function or a
   symbol is a dict here. */
function typeName(v) {
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (Array.isArray(v)) return 'list';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (v === null || v === undefined) return 'NoneType';
  return 'dict';
}

/* Python's "%s" % v: pycompat's py_str, except that a whole number from 1e21 up is written as String() writes it
   (1e+21). A value of the states Agent Tower writes, or of a caller's JSON, is a float there: JSON.stringify writes such
   a number in exponent form. */
const pyStr = (v) => (typeof v === 'number' && Number.isInteger(v) ? String(v) : py_str(v));

/* Python's `x in d` for dict `d` with string keys: a list or a dict, which Python cannot hash, raises its TypeError. */
function has(d, x) {
  if (Array.isArray(x) || isDict(x)) throw new TypeError(`unhashable type: '${typeName(x)}'`);
  return typeof x === 'string' && own(d, x);
}

/* re.match(`re`, `text`) for a pattern ending in $: also a match of `text` without the one newline that ends it. */
function matchEnd(re, text) {
  return match(re, text) || (text.endsWith('\n') ? match(re, text.slice(0, -1)) : null);
}

/* The first `n` code points of `s`. */
const head = (s, n) => [...s].slice(0, n).join('');

/* The values of the parameters `names` after the required ones, given in order or by name in an options object last
   (pycompat's keyword arguments); null for one not given. */
function argsOf(rest, names) {
  const given = rest.slice();
  const last = given[given.length - 1];
  const proto = isDict(last) ? Object.getPrototypeOf(last) : undefined;
  const kw = proto === Object.prototype || proto === null ? given.pop() : {};
  return names.map((n, i) => (own(kw, n) ? kw[n] : i < given.length ? given[i] : null));
}

/* os.path.join. */
const pjoin = os_path.join;

/* os.path.abspath. Not shared through pycompat: each module's abspath() takes a relative path, Windows or a value that
   is not a str its own way. */
function abspath(p) {
  if (process.platform === 'win32') return path.resolve(p);
  return normpath(p.startsWith('/') ? p : pjoin(process.cwd(), p));
}

/* os.path.expanduser("~"): HOME without the slashes that end it ("/" when nothing is left), or the account's home folder
   when HOME is not set; Node's home folder on Windows. */
function userHome() {
  if (process.platform === 'win32') return os.homedir();
  let home = process.env.HOME;
  if (home === undefined) {
    try { home = os.userInfo().homedir; } catch (_) { return '~'; }
  }
  return home.replace(/\/+$/, '') || '/';
}

/* os.listdir(dir): the names in the order the system gives them, as fs.readdirSync, which sorts them, does not. */
function listdir(dir) {
  const d = fs.opendirSync(dir);
  const names = [];
  try {
    for (let e = d.readSync(); e; e = d.readSync()) names.push(e.name);
  } finally {
    d.closeSync();
  }
  return names;
}

/* An error of the system, Python's OSError. Unlike pycompat's is_os_error, an error counts by having a system call
   named, and an OSError made here does not. */
const isOSError = (e) => Boolean(e) && typeof e.syscall === 'string';

/* json.load of the file `file`. A number written with a fraction or an exponent, a float in Python, comes back as a
   PyFloat, so that a check for an int can tell it apart; a Node that gives a reviver no source text (before Node 21)
   reads every number as an int. Throws when the file cannot be read or does not parse. */
function load(file) {
  const text = UTF8.decode(fs.readFileSync(file));
  return JSON.parse(text, (key, value, context) => (typeof value === 'number' && context && /[.eE]/.test(context.source) ? py_float(value) : value));
}

function shared_home() {
  return process.env.AGENT_WORK_PLAN_HOME || pjoin(userHome(), '.agent-work-plan');
}

/* {kind}, with "tool" for a permission whose tool is known, or null. */
function reason_of(raw) {
  if (!isDict(raw) || !KINDS.includes(raw.kind)) return null;
  if (raw.kind !== 'permission') return { kind: raw.kind };
  const tool = typeof raw.tool === 'string' ? head(raw.tool.split(SPACES).filter((w) => w).join(' '), MAX_TOOL) : '';
  return tool ? { kind: 'permission', tool } : { kind: 'permission' };
}

function detailOf(r) {
  if (!truthy(r)) return 0;
  return r.kind === 'permission' && !truthy(r.tool) ? 1 : 2;
}

/* [key, item] for each of another agent's conversations listed in a live window's attention file. */
function* items(now, directory) {
  const t = now === null || now === undefined ? Date.now() : now;
  const dir = directory || pjoin(shared_home(), ATTENTION_DIR);
  let names;
  try {
    names = listdir(dir);
  } catch (e) {
    if (isOSError(e)) return;
    throw e;
  }
  for (const name of names) {
    if (!matchEnd(WINDOW, name)) continue;
    let d;
    try { d = load(pjoin(dir, name)); } catch (_) { continue; }
    const at = isDict(d) ? d.at : null;
    if (!isDict(d) || !isOne(d.format) || !Array.isArray(d.items) || !isNumber(at) || !(t - Number(at) < STALE_SECONDS * 1000)) continue;
    for (const raw of d.items.slice(0, MAX_ITEMS)) {
      if (!isDict(raw) || typeof raw.sourceId !== 'string' || typeof raw.sessionId !== 'string' || raw.sourceId === steward_table.CLAUDE) continue;
      const key = source_ids.canonical_key(`${raw.sourceId}:${raw.sessionId}`);
      // steward_table.KEY already ends like Python's $, so it is matched as it stands.
      if (match(steward_table.KEY, key)) yield [key, raw];
    }
  }
}

/* shown(key, now=None, directory=None): whether a live window's attention file lists conversation `key` as shown there
   (its "here"). */
function shown(key, ...rest) {
  const [now, directory] = argsOf(rest, ['now', 'directory']);
  for (const [k, raw] of items(now, directory)) if (k === key && raw.here === true) return true;
  return false;
}

/*
 * windows_of(now=None, directory=None): key -> {here, lastActiveAt} for each of another agent's conversations a live
 * window's attention file lists: whether a window shows it, and the latest time of its last activity a window gives, 0
 * when none gives one. Unlike read(), it keeps a conversation that has stopped with its reply read.
 */
function windows_of(...rest) {
  const [now, directory] = argsOf(rest, ['now', 'directory']);
  const out = {};
  for (const [key, raw] of items(now, directory)) {
    const given = raw.lastActiveAt;
    const at = isNumber(given) && Number(given) > 0 ? given : 0;
    const had = own(out, key) ? out[key] : null;
    if (!had) {
      out[key] = { here: raw.here === true, lastActiveAt: at };
      continue;
    }
    had.here = had.here || raw.here === true;
    if (Number(at) > Number(had.lastActiveAt)) had.lastActiveAt = at;
  }
  return out;
}

/* The folder of Agent Tower's conversation host (its src/agent-host/dirs.js home()). */
function host_home() {
  const given = process.env.AGENT_TOWER_HOST_HOME;
  return given ? abspath(given) : pjoin(userHome(), '.agent-tower');
}

/* This machine's name as the host's folder is named (dirs.js hostName()). */
function hostName() {
  const first = (os.hostname() || 'localhost').split('.')[0];
  return first.replace(/[^A-Za-z0-9_-]/gu, '_').slice(0, 64) || 'localhost';
}

const HOST_SOURCE = { claude: steward_table.CLAUDE, codex: 'codex', opencode: 'opencode', antigravity: 'antigravity' };

/* The state.json of the running conversation host's newest instance whose process runs, or null. */
function live_state(home) {
  const folder = pjoin(home || host_home(), 'run', hostName(), 'instances');
  let names;
  try {
    names = listdir(folder);
  } catch (e) {
    if (isOSError(e)) return null;
    throw e;
  }
  const states = [];
  for (const name of names) {
    let d;
    try { d = load(pjoin(folder, name, 'state.json')); } catch (_) { continue; }
    if (isDict(d) && typeof d.pid === 'number' && d.pid > 0) states.push(d);
  }
  /* Newest first, by a stable sort, as Python's sort with reverse=True keeps instances started at the same time in the
     order they were listed. */
  const startedAt = (d) => (isNumber(d.startedAt) || typeof d.startedAt === 'boolean' ? Number(d.startedAt) : 0);
  states.sort((a, b) => {
    const x = startedAt(a);
    const y = startedAt(b);
    return x > y ? -1 : x < y ? 1 : 0;
  });
  return states.find((d) => alive(d.pid)) || null;
}

/* The key steward_table names the host's conversation of `engine` and `id` by, or '' for none it names. */
function host_key(engine, id) {
  if (typeof id !== 'string' || typeof engine !== 'string' || !own(HOST_SOURCE, engine)) return '';
  const source = HOST_SOURCE[engine];
  const key = source === steward_table.CLAUDE ? id.toLowerCase() : source_ids.canonical_key(`${source}:${id}`);
  return steward_table.parse(key) ? key : '';
}

/* key -> its record in the state.json of the running conversation host's newest instance whose process runs, for each
   conversation that instance has open (hosted()). */
function host_records(home) {
  const live = live_state(home);
  const convs = live ? live.conversations : null;
  const out = {};
  for (const c of (isDict(convs) ? Object.values(convs) : [])) {
    if (!isDict(c) || typeof c.id !== 'string' || !has(HOST_SOURCE, c.engine)) continue;
    const key = host_key(c.engine, c.id);
    if (!key) continue;
    out[key] = c;
  }
  return out;
}

/*
 * stopped_earlier(home=None): what the running conversation host stopped as it took over from the host of an earlier
 * build (its state.json `stoppedEarlier`, src/agent-host/state.js), { at, from: { build, version }, to: { build, version },
 * keys }, the keys named as steward_table names them; null when it stopped none, or the record cannot be read.
 */
function stopped_earlier(...rest) {
  const [home] = argsOf(rest, ['home']);
  let live = null;
  try { live = live_state(home); } catch (_) { return null; }
  const r = live && isDict(live.stoppedEarlier) ? live.stoppedEarlier : null;
  const at = r && isNumber(r.at) ? Number(r.at) : 0;
  if (!r || !(at > 0) || !Array.isArray(r.keys)) return null;
  const side = (s) => ({ build: isDict(s) && typeof s.build === 'string' ? s.build : '', version: isDict(s) && typeof s.version === 'string' ? s.version : '' });
  const keys = [];
  for (const k of r.keys) {
    const i = typeof k === 'string' ? k.indexOf(':') : -1;
    const key = i > 0 ? host_key(k.slice(0, i), k.slice(i + 1)) : '';
    if (key && !keys.includes(key)) keys.push(key);
  }
  return { at, from: side(r.from), to: side(r.to), keys };
}

/* host_started(home=None): when the running conversation host started (its state.json `startedAt`), 0 when none runs. */
function host_started(...rest) {
  const [home] = argsOf(rest, ['home']);
  let live = null;
  try { live = live_state(home); } catch (_) { return 0; }
  const at = live && isNumber(live.startedAt) ? Number(live.startedAt) : 0;
  return at > 0 ? at : 0;
}

/* A task's file among the conversation host's scheduled tasks (its src/schedules/store.js tasks/<id>.json), and the
   states of a task that ran its course (src/scheduled-tasks/page.js TERMINAL). */
const TASK_FILE = /^[0-9a-f]{12}\.json$/;
const ENDED = ['done', 'expired', 'missed', 'cancelled'];

/*
 * approvals_waiting(home=None): key -> how many of the scheduled tasks that conversation asked for wait for the user's
 * approval, from the conversation host's task files (<home>/schedules/tasks/<id>.json and <id>.state.json), as Agent
 * Tower's src/scheduled-tasks/page.js waitsForApproval() has it: a task a model made (createdBy.kind "model", the
 * conversation createdBy.key), whose state is pending, or which has not run its course and is neither rejected nor
 * approved at the revision it is at. A task with no state file has the state the host gives it then, pending until it is
 * approved. The keys are named as steward_table names them; a file that cannot be read counts for nothing.
 */
function approvals_waiting(...rest) {
  const [home] = argsOf(rest, ['home']);
  const folder = pjoin(home || host_home(), 'schedules', 'tasks');
  let names;
  try {
    names = listdir(folder);
  } catch (e) {
    if (isOSError(e)) return {};
    throw e;
  }
  const out = {};
  for (const name of names) {
    if (!TASK_FILE.test(name)) continue;
    let t;
    try { t = load(pjoin(folder, name)); } catch (_) { continue; }
    const by = isDict(t) ? t.createdBy : null;
    if (!isDict(by) || by.kind !== 'model' || typeof by.key !== 'string') continue;
    const i = by.key.indexOf(':');
    const key = i > 0 ? host_key(by.key.slice(0, i), by.key.slice(i + 1)) : '';
    if (!key) continue;
    let s = null;
    try { s = load(pjoin(folder, `${name.slice(0, -'.json'.length)}.state.json`)); } catch (_) { s = null; }
    const status = isDict(s) && typeof s.status === 'string' && s.status ? s.status : 'active';
    const a = isDict(t.approval) ? t.approval : null;
    const waits = status === 'pending'
      || (!ENDED.includes(status) && !!a && a.state !== 'rejected' && !(a.state === 'approved' && Number(a.revision) === Number(t.revision)));
    if (waits) out[key] = (own(out, key) ? out[key] : 0) + 1;
  }
  return out;
}

/* The environment variable that gives boot_at() in place of the system's answer, in milliseconds since the epoch: a
   test seam. */
const BOOT_ENV = 'AGENT_WORK_PLAN_BOOT_AT';

/*
 * When this machine started, in milliseconds since the epoch, 0 when it cannot be told: now less os.uptime(), which
 * libuv reads from a count that starts at boot and goes on while the system sleeps (Linux /proc/uptime, else
 * CLOCK_BOOTTIME; macOS CLOCK_MONOTONIC; Windows GetTickCount64()). So it moves only as the system clock is set. A
 * Windows shut down with Fast Startup on hibernates its kernel and keeps that count, so starting it again does not
 * count as a restart here.
 */
function boot_at() {
  const given = process.env[BOOT_ENV];
  if (given) return Number.isFinite(Number(given)) && Number(given) > 0 ? Number(given) : 0;
  let up = 0;
  try { up = os.uptime(); } catch (_) { return 0; }
  return Number.isFinite(up) && up > 0 ? Date.now() - Math.round(up * 1000) : 0;
}

/*
 * hosted(home=None): key -> {activity, waitingFor} for each conversation the running conversation host has open, read
 * from its instance's state.json (src/agent-host/state.js): the newest instance whose process runs. Claude Code's keys
 * are the bare session id, as steward_table names them.
 */
function hosted(...rest) {
  const [home] = argsOf(rest, ['home']);
  const out = {};
  for (const [key, c] of Object.entries(host_records(home))) {
    const activity = has(RANK, c.state) ? c.state : 'stopped';
    out[key] = { activity, waitingFor: activity === 'waiting' ? reason_of(c.waitingFor) : null };
  }
  return out;
}

/*
 * folder_of(key, now=None, directory=None, home=None): the folder another agent's conversation `key` runs in, as a live
 * window's attention file gives it (its "cwd"), else the conversation host's state file; "" when neither gives one.
 */
function folder_of(key, ...rest) {
  const [now, directory, home] = argsOf(rest, ['now', 'directory', 'home']);
  const k = steward_table.managed_id(key);
  if (!k) return '';
  for (const [found, raw] of items(now, directory)) if (found === k && typeof raw.cwd === 'string' && raw.cwd) return raw.cwd;
  const records = host_records(home);
  const c = own(records, k) ? records[k] : null;
  return c && typeof c.cwd === 'string' ? c.cwd : '';
}

/* in_host(key, home=None): whether the conversation host has conversation `key` open: its agent goes on whether or not
   a window shows it. */
function in_host(key, ...rest) {
  const [home] = argsOf(rest, ['home']);
  const k = steward_table.managed_id(key);
  return Boolean(k) && own(hosted(home), k);
}

/* open_now(key, now=None, directory=None, home=None): whether conversation `key` is open: a window shows it, or its
   agent goes on in the conversation host. */
function open_now(key, ...rest) {
  const [now, directory, home] = argsOf(rest, ['now', 'directory', 'home']);
  return shown(key, now, directory) || in_host(key, home);
}

/*
 * read(now=None, directory=None, home=None): key -> {activity, unseen, waitingFor}: from the windows' attention files,
 * and for a conversation that no window lists, from the conversation host's state file while it is at work or waiting
 * there.
 */
function read(...rest) {
  const [now, directory, home] = argsOf(rest, ['now', 'directory', 'home']);
  const out = {};
  for (const [key, raw] of items(now, directory)) {
    let activity;
    if (has(RANK, raw.activity)) activity = raw.activity;
    else activity = has(OF_STATE, raw.state) ? OF_STATE[raw.state] : '';
    const unseen = typeof raw.unseen === 'boolean' ? raw.unseen : raw.state === 'unread';
    if (!activity || (activity === 'stopped' && !unseen)) continue;
    const it = { activity, unseen, waitingFor: activity === 'waiting' ? reason_of(raw.waitingFor) : null };
    const had = own(out, key) ? out[key] : null;
    if (!had) {
      out[key] = it;
      continue;
    }
    const win = RANK[activity] < RANK[had.activity] ? it : had;
    out[key] = {
      activity: win.activity,
      unseen: had.unseen || unseen,
      waitingFor: win.activity === 'waiting' ? (detailOf(it.waitingFor) > detailOf(had.waitingFor) ? it.waitingFor : had.waitingFor) : null,
    };
  }
  for (const [key, h] of Object.entries(hosted(home))) {
    if (own(out, key) || !steward_table.is_other(key) || h.activity === 'stopped') continue;
    out[key] = { activity: h.activity, unseen: false, waitingFor: h.waitingFor };
  }
  return out;
}

function words(st) {
  if (!truthy(st)) return 'idle, or not open in any window';
  if (!own(st, 'activity')) throw new KeyError('activity');
  if (st.activity === 'waiting') {
    const w = truthy(st.waitingFor) ? st.waitingFor : {};
    if (!isDict(w)) throw new AttributeError(`'${typeName(w)}' object has no attribute 'get'`);
    if (w.kind === 'permission') return `waiting for the user to approve ${pyStr(truthy(w.tool) ? w.tool : 'a tool')} in its window`;
    if (w.kind === 'question') return 'waiting for the user to answer a question in its window';
    return 'waiting for the user in its window';
  }
  if (st.activity === 'working') return 'working';
  if (st.activity === 'background') return 'running background work';
  return truthy(st.unseen) ? 'idle, reply not read by the user' : 'idle';
}

module.exports = {
  ATTENTION_DIR, FORMAT, STALE_SECONDS, MAX_ITEMS, MAX_TOOL, WINDOW, RANK, OF_STATE, KINDS, HOST_SOURCE, BOOT_ENV,
  shared_home, reason_of, shown, windows_of, host_home, hosted, in_host, open_now, read, words, folder_of, stopped_earlier,
  host_started, boot_at, approvals_waiting,
};
