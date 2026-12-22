// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files of the scheduled tasks, under <base>/schedules/ (<base> as src/agent-host/dirs.js has it, ~/.agent-tower or
 * AGENT_TOWER_HOST_HOME):
 *
 *   enabled.json                       { format, writer, enabled, runInBackground?, autostart?, newConversations?,
 *                                      deleteAfterMinutes?, removeOneTimeAfterDays? }: written by the windows, read
 *                                      here; `autostart` the user's answer to writing the system's entry that runs tasks
 *                                      while VS Code is closed (true, false, absent before they were asked);
 *                                      `newConversations` whether tasks that start a new conversation run
 *                                      (agentTower.chat.scheduledNewConversations; absent, as an earlier build writes it,
 *                                      is off); `deleteAfterMinutes` how long a temporary conversation such a task
 *                                      started is kept once its turn has ended
 *                                      (agentTower.temporaryConversations.deleteAfterMinutes, 1 to 1440; absent, 10);
 *                                      `removeOneTimeAfterDays` the days a one-time task stays once it has run or was
 *                                      missed (agentTower.chat.scheduledTasksRemoveOneTimeAfterDays; 0 keeps them;
 *                                      absent, or not a whole number of days, is REMOVE_DAYS)
 *   tasks/<id>.json                    a task's definition
 *   tasks/<id>.state.json              its state
 *   tasks/<id>.runs/<slot>-<n>.json    one record per run, the latest RUNS_KEPT kept
 *   tasks/<id>.running/owner.json      the claim of the run under way: the folder made with mkdir is the claim
 *   archive/<id>.json                  { format, writer, task, keys }: the conversations that task `id` started and that
 *                                      are to be archived, `keys` their host keys; kept apart from the task's files so
 *                                      that it outlives the task once the user deletes it, and its records once they are
 *                                      pruned
 *   temps/<id>.json                    { format, writer, task, items }: the temporary conversations that task `id`'s
 *                                      runs started, each with what became of it (src/agent-host/schedule-temps.js);
 *                                      apart from the task's files for the same reason
 *
 * Only the conversation host writes here, but for enabled.json (and trust/, which src/agent-host keeps apart). Folders
 * are 0700 and files 0600; a folder or file that is a symbolic link is not followed, so that a link put in its place
 * cannot make the host read or write elsewhere: a folder that is one leaves the store unusable (ready() says why), a
 * file that is one reads as none, and every write goes to a new temporary file renamed over the name, which replaces a
 * link rather than writing through it. Every file written carries `format` and `writer` (format.js).
 *
 * The decisions are scheduler.js's; this file only reads and writes. No editor API here.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { FORMAT, writerStamp } = require('./format');

const RUNS_KEPT = 200;
/* The minutes a scheduled task's temporary conversation is kept once its turn has ended, when the windows gave none, as
   agentTower.temporaryConversations.deleteAfterMinutes defaults to, and the range that setting has. */
const TEMP_MINUTES = 10;
const minutesOf = (v) => (Number.isInteger(v) && v >= 1 && v <= 1440 ? v : TEMP_MINUTES);
/* The days a one-time task that has run stays when enabled.json gives none. */
const REMOVE_DAYS = 3;
const ID_RE = /^[0-9a-f]{12}$/;
const RUN_RE = /^(\d{1,16})-(\d{1,6})\.json$/;
/* A file of this store is a few kilobytes; one far larger is not one of them. */
const FILE_MAX = 1024 * 1024;
const NOFOLLOW = fs.constants.O_NOFOLLOW || 0;

/* Makes folder `p` if it is not there, and checks that it is a folder of this user's, not a link; tightens its mode. */
function safeDir(p) {
  try { fs.mkdirSync(p, { mode: 0o700 }); } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
  const st = fs.lstatSync(p);
  if (st.isSymbolicLink()) throw new Error(`${p} is a symbolic link`);
  if (!st.isDirectory()) throw new Error(`${p} is not a folder`);
  if (process.platform !== 'win32') {
    if (typeof process.getuid === 'function' && st.uid !== process.getuid()) throw new Error(`${p} belongs to another user`);
    if ((st.mode & 0o077) !== 0) fs.chmodSync(p, 0o700);
  }
  return p;
}

/* The JSON object in `file`, or null when there is none, it is a link, or it is not one. */
function readJson(file) {
  let fd = -1;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | NOFOLLOW);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > FILE_MAX) return null;
    const v = JSON.parse(fs.readFileSync(fd, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (_) { return null; } finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
}

/* Replaces `file` with `value` through a new temporary file beside it, readable by its owner only. */
function writeJson(file, value) {
  const part = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  let fd = -1;
  try {
    fd = fs.openSync(part, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | NOFOLLOW, 0o600);
    fs.writeFileSync(fd, `${JSON.stringify(value, null, 1)}\n`);
    fs.closeSync(fd);
    fd = -1;
    fs.renameSync(part, file);
  } catch (e) {
    if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } }
    try { fs.unlinkSync(part); } catch (_) { /* never made, or moved */ }
    throw e;
  }
}

/*
 * opts: base (the folder of dirs.js), info ({ build, version, installed } for the writer stamp), now().
 */
function createStore(opts = {}) {
  const base = opts.base || require('../agent-host/dirs').home();
  const now = opts.now || Date.now;
  const root = path.join(base, 'schedules');
  const tasks = path.join(root, 'tasks');
  const fileOf = (id) => path.join(tasks, `${id}.json`);
  const stateOf = (id) => path.join(tasks, `${id}.state.json`);
  const runsOf = (id) => path.join(tasks, `${id}.runs`);
  const runningOf = (id) => path.join(tasks, `${id}.running`);
  const archive = path.join(root, 'archive');
  const archiveOf = (id) => path.join(archive, `${id}.json`);
  const temps = path.join(root, 'temps');
  const tempsOf = (id) => path.join(temps, `${id}.json`);
  const stamped = (doc) => Object.assign({}, doc, { format: FORMAT, writer: writerStamp(opts.info, now()) });
  /* Whether every folder of `dirs` is there as a folder, not a link: reading through a linked folder would read
     elsewhere, which O_NOFOLLOW, for the last part of a path only, does not prevent. */
  const realDirs = (...dirs) => dirs.every((p) => { try { const st = fs.lstatSync(p); return st.isDirectory() && !st.isSymbolicLink(); } catch (_) { return false; } });
  const usable = () => realDirs(root, tasks);
  const checkId = (id) => {
    if (!ID_RE.test(String(id || ''))) throw new Error('not a task id');
    if (!usable()) throw new Error(`${tasks} is not a folder of its own`);
    return String(id);
  };

  /* '' once the folders are there and safe to use, else why not. */
  function ready() {
    try {
      require('../agent-host/files').privateDir(base);
      safeDir(root);
      safeDir(tasks);
      return '';
    } catch (e) { return String((e && e.message) || e).slice(0, 300); }
  }

  /* The windows' switch: { enabled, runInBackground, autostart, newConversations, deleteAfterMinutes,
     removeOneTimeAfterDays, tooNew }, all false when there is none, autostart null while the user has not answered,
     deleteAfterMinutes 10 when not given, the days REMOVE_DAYS unless given. */
  function enabled() {
    const off = { enabled: false, runInBackground: false, autostart: null, newConversations: false, deleteAfterMinutes: TEMP_MINUTES,
      removeOneTimeAfterDays: REMOVE_DAYS, tooNew: false };
    const st = (() => { try { return fs.lstatSync(root); } catch (_) { return null; } })();
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return off;
    const doc = readJson(path.join(root, 'enabled.json'));
    if (!doc) return off;
    if (require('./format').tooNew(doc)) return Object.assign({}, off, { tooNew: true });
    return { enabled: doc.enabled === true, runInBackground: doc.runInBackground !== false, autostart: typeof doc.autostart === 'boolean' ? doc.autostart : null,
      newConversations: doc.newConversations === true, deleteAfterMinutes: minutesOf(doc.deleteAfterMinutes),
      removeOneTimeAfterDays: Number.isInteger(doc.removeOneTimeAfterDays) && doc.removeOneTimeAfterDays >= 0 && doc.removeOneTimeAfterDays <= 3650 ? doc.removeOneTimeAfterDays : REMOVE_DAYS,
      tooNew: false };
  }

  function ids() {
    if (!usable()) return [];
    let names = [];
    try { names = fs.readdirSync(tasks); } catch (_) { return []; }
    return names.filter((n) => n.endsWith('.json') && ID_RE.test(n.slice(0, -5))).map((n) => n.slice(0, -5)).sort();
  }

  const readable = (id) => ID_RE.test(String(id || '')) && usable();
  const task = (id) => (readable(id) ? readJson(fileOf(id)) : null);
  const state = (id) => (readable(id) ? readJson(stateOf(id)) : null);
  const putTask = (doc) => { const v = stamped(doc); writeJson(fileOf(checkId(doc.id)), v); return v; };
  const putState = (id, doc) => { const v = stamped(doc); writeJson(stateOf(checkId(id)), v); return v; };

  /* The run records of task `id`, oldest first: [{ slot, n, doc }]. */
  function runs(id) {
    if (!readable(id) || !realDirs(runsOf(id))) return [];
    let names = [];
    try { names = fs.readdirSync(runsOf(id)); } catch (_) { return []; }
    const out = [];
    for (const n of names) {
      const m = RUN_RE.exec(n);
      if (!m) continue;
      const doc = readJson(path.join(runsOf(id), n));
      if (doc) out.push({ slot: Number(m[1]), n: Number(m[2]), doc });
    }
    return out.sort((a, b) => a.slot - b.slot || a.n - b.n);
  }

  /* The records of task `id`'s run of slot `slot`, oldest first. */
  function runsOfSlot(id, slot) {
    if (!readable(id) || !realDirs(runsOf(id))) return [];
    let names = [];
    try { names = fs.readdirSync(runsOf(id)); } catch (_) { return []; }
    const out = [];
    for (const n of names) {
      const m = RUN_RE.exec(n);
      if (!m || Number(m[1]) !== slot) continue;
      const doc = readJson(path.join(runsOf(id), n));
      if (doc) out.push({ slot, n: Number(m[2]), doc });
    }
    return out.sort((a, b) => a.n - b.n);
  }

  /* Writes record `n` of slot `slot` of task `id`, then removes the oldest records past RUNS_KEPT. */
  function putRun(id, slot, n, doc) {
    checkId(id);
    safeDir(runsOf(id));
    const v = stamped(doc);
    writeJson(path.join(runsOf(id), `${Math.floor(slot)}-${Math.floor(n)}.json`), v);
    prune(id);
    return v;
  }

  function prune(id, keep = RUNS_KEPT) {
    const all = runs(id);
    for (const r of all.slice(0, Math.max(0, all.length - keep))) {
      try { fs.unlinkSync(path.join(runsOf(id), `${r.slot}-${r.n}.json`)); } catch (_) { /* gone */ }
    }
  }

  /* Removes every file of task `id`: its definition first, so that it is no longer listed. */
  function remove(id) {
    checkId(id);
    for (const f of [fileOf(id), stateOf(id)]) { try { fs.unlinkSync(f); } catch (_) { /* none */ } }
    for (const d of [runsOf(id), runningOf(id)]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) { /* left */ } }
  }

  /* Takes the claim of task `id`'s run: { ok: true }, or { ok: false, owner } with what its holder wrote. */
  function claim(id, owner) {
    checkId(id);
    const dir = runningOf(id);
    try { fs.mkdirSync(dir, { mode: 0o700 }); } catch (e) {
      if (e && e.code === 'EEXIST') return { ok: false, owner: readJson(path.join(dir, 'owner.json')) };
      throw e;
    }
    writeJson(path.join(dir, 'owner.json'), owner);
    return { ok: true };
  }

  /* What the holder of task `id`'s claim wrote, null when it wrote nothing (yet), undefined when there is no claim. */
  function claimOf(id) {
    if (!readable(id)) return undefined;
    const dir = runningOf(id);
    let st = null;
    try { st = fs.lstatSync(dir); } catch (_) { return undefined; }
    /* Something else in the claim's place, a link among them, holds it as a claim nobody refreshes. */
    if (!st.isDirectory() || st.isSymbolicLink()) return { at: st.mtimeMs, heartbeatAt: st.mtimeMs };
    const o = readJson(path.join(dir, 'owner.json'));
    return o || { at: st.mtimeMs, heartbeatAt: st.mtimeMs };
  }

  const heartbeat = (id, owner) => { try { writeJson(path.join(runningOf(id), 'owner.json'), owner); return true; } catch (_) { return false; } };
  const release = (id) => { try { fs.rmSync(runningOf(id), { recursive: true, force: true }); } catch (_) { /* left for a takeover */ } };
  /* Moves a stale claim aside and removes it: of two takers at once, one moves it. Whether this one did. */
  const takeOver = (id) => require('../agent-host/files').removeAside(runningOf(checkId(id)));

  /* The conversations to archive: [{ id, keys }] of each list that a host of this format wrote. */
  function archiveDue() {
    if (!realDirs(root, archive)) return [];
    let names = [];
    try { names = fs.readdirSync(archive); } catch (_) { return []; }
    const out = [];
    for (const n of names.sort()) {
      const id = n.endsWith('.json') ? n.slice(0, -5) : '';
      if (!ID_RE.test(id)) continue;
      const doc = readJson(archiveOf(id));
      if (!doc || require('./format').tooNew(doc) || !Array.isArray(doc.keys)) continue;
      out.push({ id, keys: doc.keys.filter((k) => typeof k === 'string' && k) });
    }
    return out;
  }
  /* Sets task `id`'s list of conversations to archive to `keys`; an empty list removes the file. */
  function putArchive(id, keys) {
    if (!ID_RE.test(String(id || ''))) throw new Error('not a task id');
    const list = [...new Set((Array.isArray(keys) ? keys : []).filter((k) => typeof k === 'string' && k))];
    if (!list.length) { try { fs.unlinkSync(archiveOf(id)); } catch (_) { /* none */ } return; }
    safeDir(root);
    safeDir(archive);
    writeJson(archiveOf(id), stamped({ task: id, keys: list }));
  }
  /* Adds `keys` to task `id`'s list. */
  const addArchive = (id, keys) => {
    const had = (archiveDue().find((x) => x.id === id) || { keys: [] }).keys;
    putArchive(id, had.concat(Array.isArray(keys) ? keys : []));
  };

  /* The temporary conversations of the tasks: [{ id, items }] of each list that a host of this format wrote, `items`
     plain objects as schedule-temps.js wrote them. */
  function tempsAll() {
    if (!realDirs(root, temps)) return [];
    let names = [];
    try { names = fs.readdirSync(temps); } catch (_) { return []; }
    const out = [];
    for (const n of names.sort()) {
      const id = n.endsWith('.json') ? n.slice(0, -5) : '';
      if (!ID_RE.test(id)) continue;
      const doc = readJson(tempsOf(id));
      if (!doc || require('./format').tooNew(doc) || !Array.isArray(doc.items)) continue;
      out.push({ id, items: doc.items.filter((x) => x && typeof x === 'object' && typeof x.key === 'string' && x.key) });
    }
    return out;
  }
  /* Sets task `id`'s list to `items`; an empty list removes the file. */
  function putTemps(id, items) {
    if (!ID_RE.test(String(id || ''))) throw new Error('not a task id');
    const list = (Array.isArray(items) ? items : []).filter((x) => x && typeof x === 'object' && typeof x.key === 'string' && x.key);
    if (!list.length) { try { fs.unlinkSync(tempsOf(id)); } catch (_) { /* none */ } return; }
    safeDir(root);
    safeDir(temps);
    writeJson(tempsOf(id), stamped({ task: id, items: list }));
  }

  return { root, tasks, ready, enabled, ids, task, state, putTask, putState, runs, runsOfSlot, putRun, prune, remove, claim, claimOf, heartbeat, release, takeOver,
    archiveDue, putArchive, addArchive, tempsAll, putTemps, paths: { fileOf, stateOf, runsOf, runningOf, archiveOf, tempsOf } };
}

module.exports = { createStore, readJson, writeJson, safeDir, RUNS_KEPT, REMOVE_DAYS, ID_RE, TEMP_MINUTES };
