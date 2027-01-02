// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice Agent Tower sends a conversation whose turn an update of Agent Tower or a restart of the machine cut off,
 * while agentTower.chat.resumeInterruptedTurns is on, as it is by default (the user turns it off who would rather start
 * a stopped conversation again by hand). It asks the conversation to look at what ended while it was stopped and carry
 * on, as a supervisor asks the conversations it leads (shared/plugin/skills/supervisor/SKILL.md). One a supervisor leads
 * is sent it too, and the lead supervisor then gets one supervisor notice (leadText()) naming the ones it resumed and
 * the ones it could not, with why, so that the supervisor resumes only those.
 * The host sends them (host.js resumeCut()); this file has what that reads and writes:
 *
 *   <base>/resume-turns.json        the setting as a window last wrote it, { format, on, at }: each window writes it as
 *                                   it starts and when the setting changes (writeSetting()), and the host reads it as
 *                                   it is about to send (readSetting()), so that a host started with no window, as one
 *                                   at boot for a scheduled task, goes by the windows' last word. No file, or one that cannot be read, is the default: on.
 *   run/<host>/at-work/<id>.json    the conversations host instance <id> has at work (createAtWork()): { format,
 *                                   instanceId, pid, start, at, stoppedAt?, conversations: [{ key, engine, id, cwd,
 *                                   state }] }, written again a little after that list changes, `at` the time of the
 *                                   write. A host that ends as it was asked to (a hand-over, the user's stop, its idle
 *                                   exit) removes its file. One a signal stops, as a machine that shuts down stops it,
 *                                   adds the time of the signal (`stoppedAt`) to what it last wrote and leaves the file;
 *                                   one that never gets to exit (power lost, the process killed) leaves it as it was.
 *   run/<host>/resume-told/         one empty file per conversation and stop it was told of, made only when there is
 *                                   none (claim()), so that a stop is told once whichever host takes it up.
 *
 * At work is 'working' or 'background' in the host's state (host.js stateOf()): a turn runs, or work the conversation
 * left runs in the background, as the supervisor skill counts it. One that waits for the user's answer, or is idle with
 * a work plan row in progress, is not.
 *
 * The file lags the host's state by WRITE_MS, and a signal adds its time to what is on disk rather than to what the
 * host has then: as a machine shuts down, the agents' programs may end a moment before their host hears the signal,
 * and their ends would otherwise take them off the list the restart is told by.
 *
 * A host that starts takes the files of the instances whose process is gone (takeLeft()), removing them: a file whose
 * last time (`stoppedAt`, else `at`) is earlier than this machine's boot (bootAt()) was left as the machine restarted,
 * and its conversations are told of the restart; any other was left by a host that crashed, or that a signal stopped on
 * a machine that went on running, and nothing is told.
 *
 * No editor API here.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJson, writeAtomic, privateDir } = require('./files');
const { withEnd } = require('../../chat/src/notices');

const FORMAT = 1;
const SETTING = 'agentTower.chat.resumeInterruptedTurns';
const SETTING_FILE = 'resume-turns.json';
const AT_WORK_DIR = 'at-work';
const TOLD_DIR = 'resume-told';
/* How long a claim is kept: far longer than any stop takes to be told. */
const TOLD_KEEP_MS = 30 * 24 * 3600e3;
/* The states of a conversation at work (host.js stateOf()). */
const AT_WORK = Object.freeze(['working', 'background']);
/* How long after a change the file is written. */
const WRITE_MS = 1000;
/* How far the boot time may be from the last time a file gives and still not count as after it: os.uptime() and the
   clock are read at different moments. */
const BOOT_SLACK_MS = 2000;
/* The variable that gives bootAt() in place of the system's answer, in milliseconds since the epoch, as the work plan
   plugin's boot_at() reads it (shared/plugin/claude/agent_states.js): a test seam. */
const BOOT_ENV = 'AGENT_WORK_PLAN_BOOT_AT';
/* How a notice of Agent Tower's begins (chat/src/ui/view-model.js NOTICE_HEAD). */
const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';

/*
 * When this machine started, in milliseconds since the epoch, 0 when it cannot be told: now less os.uptime(), as the
 * work plan plugin's boot_at() reads it. A Windows shut down with Fast Startup on keeps its uptime, so starting it again
 * does not count as a restart.
 */
function bootAt(env = process.env, now = Date.now()) {
  const given = env[BOOT_ENV];
  if (given) return Number.isFinite(Number(given)) && Number(given) > 0 ? Number(given) : 0;
  let up = 0;
  try { up = os.uptime(); } catch (_) { return 0; }
  return Number.isFinite(up) && up > 0 ? now - Math.round(up * 1000) : 0;
}

/* Writes the setting for the host under `base` (dirs.js home()); false when it could not be written. */
function writeSetting(base, on, now = Date.now()) {
  try {
    fs.mkdirSync(base, { recursive: true, mode: 0o700 });
    writeAtomic(path.join(base, SETTING_FILE), `${JSON.stringify({ format: FORMAT, on: on === true, at: now })}\n`);
    return true;
  } catch (_) { return false; }
}

/* Whether the setting is on, as a window last wrote it under `base`: on unless a window wrote it off. */
function readSetting(base) {
  const v = readJson(path.join(base, SETTING_FILE));
  return !(v && v.on === false);
}

const cleanRow = (c) => (c && typeof c.key === 'string' && c.key && typeof c.id === 'string' && c.id && typeof c.engine === 'string' && c.engine
  ? { key: c.key, engine: c.engine, id: c.id, cwd: String(c.cwd || ''), state: String(c.state || '') } : null);

/*
 * The file of host instance `self` ({ instanceId, pid, start }) under `run` (dirs.js d.run). set(key, row) takes each
 * state row the host writes (state.js), drop(key) one it drops; stopped(at) is a signal's stop at `at`, and remove() any
 * other end. After either nothing is written.
 */
function createAtWork({ run, self, now = Date.now, log = () => {}, writeMs = WRITE_MS }) {
  const file = path.join(run, AT_WORK_DIR, `${self.instanceId}.json`);
  const rows = new Map();
  let timer = null;
  let done = false;
  /* What is on disk: the body last written, or null when there is no file. */
  let onDisk = null;
  const clear = () => { if (timer) clearTimeout(timer); timer = null; };
  const unlink = () => { try { fs.rmSync(file, { force: true }); } catch (_) { /* left for the next host */ } onDisk = null; };
  const put = (body) => {
    try {
      privateDir(path.dirname(file));
      writeAtomic(file, `${JSON.stringify(body)}\n`);
      onDisk = body;
    } catch (e) { log(`writing ${file} failed: ${(e && e.message) || e}`); }
  };
  function write() {
    timer = null;
    if (done) return;
    const conversations = [...rows.values()];
    if (!conversations.length) { if (onDisk) unlink(); return; }
    put({ format: FORMAT, instanceId: self.instanceId, pid: self.pid, start: self.start === undefined ? null : self.start, at: now(), conversations });
  }
  const soon = () => {
    if (done || timer) return;
    timer = setTimeout(write, writeMs);
    if (typeof timer.unref === 'function') timer.unref();
  };
  return {
    file,
    set(key, row) {
      if (done) return;
      const had = rows.get(key);
      if (!row || !AT_WORK.includes(row.state) || row.standby || row.empty) {
        if (had) { rows.delete(key); soon(); }
        return;
      }
      const next = cleanRow({ ...row, key });
      if (!next) return;
      if (had && had.state === next.state && had.cwd === next.cwd) return;
      rows.set(key, next);
      soon();
    },
    drop(key) { if (!done && rows.delete(key)) soon(); },
    stopped(at) {
      if (done) return;
      clear();
      done = true;
      if (onDisk) put({ ...onDisk, stoppedAt: Number(at) || now() });
    },
    remove() { clear(); done = true; unlink(); },
    rows: () => [...rows.values()],
  };
}

/*
 * The files under `run` of host instances other than `instanceId` whose process is gone (`alive(pid, start)` false),
 * each taken: removed, so that it is gone on with once. Returns, for each a restart of this machine left (`boot`, from
 * bootAt(), later than its last time), { cause: 'restart', at, stoppedAt, bootAt, conversations }; the others are
 * logged and dropped. A file of a newer format, a newer build's, and one whose host still runs are left as they are.
 */
function takeLeft({ run, instanceId, alive = () => false, boot = bootAt(), log = () => {} }) {
  const dir = path.join(run, AT_WORK_DIR);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    if (n === `${instanceId}.json`) continue;
    const file = path.join(dir, n);
    const v = readJson(file);
    if (v && Number(v.format) > FORMAT) continue;
    let runs = false;
    try { runs = !!v && alive(Number(v.pid), v.start === undefined ? null : v.start) === true; } catch (_) { runs = false; }
    if (runs) continue;
    try { fs.rmSync(file, { force: true }); } catch (_) { continue; }
    if (!v || v.format !== FORMAT || !Array.isArray(v.conversations)) continue;
    const conversations = v.conversations.map(cleanRow).filter((c) => c && AT_WORK.includes(c.state));
    if (!conversations.length) continue;
    const stoppedAt = Number(v.stoppedAt) > 0 ? Number(v.stoppedAt) : 0;
    const last = stoppedAt || Number(v.at) || 0;
    if (!(boot > 0) || !(last > 0) || !(boot > last + BOOT_SLACK_MS)) {
      log(`host instance ${String(v.instanceId || n)} left ${conversations.length} conversation(s) at work, ${stoppedAt ? 'stopped by a signal' : 'as its process ended'} on a machine that did not restart since; none is told`);
      continue;
    }
    out.push({ cause: 'restart', at: last, stoppedAt, bootAt: boot, conversations });
  }
  return out;
}

const safe = (k) => String(k).replace(/[^A-Za-z0-9.-]/g, '-').slice(0, 160);

/*
 * Claims the notice of stop `stop` (a string naming it) for conversation `key` under `run`: true for the first claim,
 * false when it was claimed already, by this host or another. Claims older than TOLD_KEEP_MS go as the first one is
 * made. Without a folder the claim holds in this process alone (`mine`).
 */
function createClaims({ run, now = Date.now }) {
  const dir = path.join(run, TOLD_DIR);
  const mine = new Set();
  let pruned = false;
  return (key, stop) => {
    const name = `${safe(key)}.${safe(stop)}`;
    if (mine.has(name)) return false;
    mine.add(name);
    try { privateDir(dir); } catch (_) { return true; }
    if (!pruned) {
      pruned = true;
      try {
        for (const n of fs.readdirSync(dir)) {
          const f = path.join(dir, n);
          try { if (now() - fs.statSync(f).mtimeMs > TOLD_KEEP_MS) fs.unlinkSync(f); } catch (_) { /* gone */ }
        }
      } catch (_) { /* not read */ }
    }
    try { fs.writeFileSync(path.join(dir, name), '', { flag: 'wx' }); return true; } catch (e) { return !(e && e.code === 'EEXIST'); }
  };
}

const pad = (n) => String(n).padStart(2, '0');
/* `ms` as "YYYY-MM-DD HH:MM UTC". */
const utc = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`; };

/*
 * The notice for a stop: `cause` 'update' (an Agent Tower update had the earlier build's background process stop it,
 * at `at`, `from` and `to` the versions where known) or 'restart' (the machine restarted, `stoppedAt` the time its
 * background process was stopped as the machine shut down, 0 where not known, and `bootAt` when the machine started
 * again). It ends with Agent Tower's end line (withEnd).
 */
const versionsOf = ({ from = '', to = '' }) => (from && to && from !== to ? ` from ${from} to ${to}` : '');

function noticeText({ cause, at = 0, from = '', to = '', stoppedAt = 0, bootAt: boot = 0 }) {
  const versions = versionsOf({ from, to });
  const stopped = 'stopped your last turn and any background commands or waits you had running.';
  let what = `An Agent Tower update${versions} ${stopped} This happened at ${utc(at)}, when the new background process asked the earlier process to stop.`;
  if (cause === 'restart') {
    what = `A machine restart ${stopped}`;
    if (stoppedAt > 0 && boot > 0) what += ` The background process stopped at ${utc(stoppedAt)} during shutdown, and the machine started again at ${utc(boot)}.`;
    else if (boot > 0) what += ` The machine started again at ${utc(boot)}.`;
  }
  const ask = 'Read the output of any commands you left running to see what finished while you were stopped. If you started any `claude --bg` '
    + 'sessions, check which are still running. Restart the waits you still need, then continue your task.';
  return withEnd(`${NOTICE_HEAD} ${what} ${ask}`);
}

/* The longest title a supervisor notice gives a conversation. */
const MAX_TITLE = 100;
/*
 * The supervisor notice for the lead supervisor of conversations that stop `stop` cut off (noticeText() takes the same
 * fields): `resumed`, [{ key, title }], the ones that took the notice and started a turn; `failed`, [{ key, title,
 * reason }], the ones that could not be opened or did not take it. Each is named by its key in the supervisors' table.
 * `tools` words it for a supervisor with the supervise_* tools. It begins as the supervisors' notices do
 * (src/supervisors/table.js NOTICE_HEAD) and ends with Agent Tower's end line (withEnd); with nothing failed, it ends
 * as a notice of changes does, with when to read a conversation and how to answer one that needs nothing.
 */
function leadText(stop, { resumed = [], failed = [], tools = false } = {}) {
  const table = require('../supervisors/table');
  const who = (c) => (c.title ? `"${String(c.title).slice(0, MAX_TITLE)}" (${c.key})` : c.key);
  /* The first sentence says how many it stopped and what became of them, as the chat page folds the notice to it. */
  const n = resumed.length + failed.length;
  const them = n === 1 ? 'the turn of a conversation you lead' : n > 1 ? `the turns of ${n} conversations you lead` : 'the turns of conversations you lead';
  const it = n === 1 ? 'it' : 'them';
  const became = resumed.length && failed.length ? `; Agent Tower resumed ${resumed.length} and could not resume ${failed.length}`
    : resumed.length ? `, and Agent Tower resumed ${it}` : failed.length ? `, and Agent Tower could not resume ${it}` : '';
  const cause = stop.cause === 'restart'
    ? `A machine restart stopped ${them}${became}.${Number(stop.bootAt) > 0 ? ` The machine started again at ${utc(Number(stop.bootAt))}.` : ''}`
    : `An Agent Tower update${versionsOf(stop)} at ${utc(Number(stop.at) || 0)} stopped ${them}${became}.`;
  const parts = [cause];
  if (resumed.length) {
    const one = resumed.length === 1;
    parts.push(`Agent Tower resumed ${one ? 'this one' : 'these'}, sending ${one ? 'it' : 'each'} a notice to carry on: ${resumed.map(who).join(', ')}. `
      + `Do not resume ${one ? 'it' : 'them'} yourself.`);
  }
  if (failed.length) {
    const one = failed.length === 1;
    parts.push(`Agent Tower could not resume ${one ? 'this one' : 'these'}: ${failed.map((c) => `${who(c)}: ${c.reason}`).join('; ')}. `
      + `Resume ${one ? 'it' : 'them'} yourself, as the supervisor skill says.`);
  }
  const tail = failed.length ? '' : tools ? table.PEEK_TOOLS : table.PEEK_SKILL;
  return withEnd(`${table.NOTICE_HEAD}, not a message from the user: ${parts.join(' ')}${tail}`);
}

module.exports = { FORMAT, SETTING, SETTING_FILE, AT_WORK_DIR, TOLD_DIR, AT_WORK, WRITE_MS, BOOT_SLACK_MS, BOOT_ENV, NOTICE_HEAD,
  bootAt, writeSetting, readSetting, createAtWork, takeLeft, createClaims, noticeText, leadText };
