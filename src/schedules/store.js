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
 *                                      absent, or not a whole number of days, is REMOVE_DAYS); `commands` whether tasks
 *                                      that run a command run (agentTower.chat.scheduledCommands; absent, as an earlier
 *                                      build writes it, is off)
 *   tasks/<id>.json                    a task's definition
 *   tasks/<id>.state.json              its state
 *   tasks/<id>.runs/<slot>-<n>.json    one record per run, the latest RUNS_KEPT kept
 *   tasks/<id>.runs/<slot>-<n>.log     a command task's run's output (src/agent-host/command-run.js), removed with its
 *                                      record's file when that is pushed out to the history
 *   tasks/<id>.history/<YYYY-MM>.jsonl the records pushed out of those, one line each, in the file of the UTC month the
 *                                      record ended in (below)
 *   tasks/<id>.running/owner.json      the claim of the run under way: the folder made with mkdir is the claim
 *   tasks/<id>.approved/, .proposed/   a model's command's files' texts as the user approved them, and as the window
 *                                      shows them for approval (src/schedules/model-command.js), removed with the task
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
 * The history. A task keeps its whole history: of its records past the latest RUNS_KEPT, each that prune() pushes out
 * goes first as one line into its month file, then its own file goes, so that the record files stay at RUNS_KEPT and
 * the scheduler goes on reading and writing them alone, as before there was a history. A record is pushed out only once
 * it has ended (any outcome but dispatched): one still under way may yet change, so it keeps its file, and the oldest
 * ended ones go in its place. A line is the record cut to what the history shows (historyLine): `k` "<slot>-<n>", the
 * record's own name, first, then `f` (FORMAT) and the record's fields but `seen`, `format` and `writer` (a writer stamp
 * is some 180 bytes, a line 250 to 600), with `engine` the agent of the conversation it started; it is written
 * whole by one write() to the end of the file (appendLine). Two lines name one record only where a host stopped between
 * writing the line and removing the record's file, or two hosts pushed out the same record at once: each record is read
 * once, by `k`, from its file while that is there, else from the first of its lines. A record keeps its number when its
 * line is read: runsOfSlot() looks in the month files too for a slot no
 * newer than the oldest record file, which only a slot of long ago is, so that a slot whose record was pushed out is
 * still one that ran (a one-time task's, after many runs of Run now) and its next record takes the next number. An
 * earlier build, which knows no history, removes the records it pushes out, which then are in no history.
 *
 * history(id, { page, anchor }) reads it newest first, HISTORY_PAGE runs to a page: the record files, newest first,
 * then the month files from the newest, each newest line first, a line that cannot be read or that names a record read
 * already left out. `anchor` is the count of runs the page numbers stand on, as the first page was read at, so that a
 * page stays where it is while new runs come; the runs newer than it are `newer`. A month file's count of runs is kept
 * while its size and time of change stay, so that once counted a page reads the record files it shows and the month
 * files it shows, and no other.
 *
 * The decisions are scheduler.js's; this file only reads and writes. No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');
const { FORMAT, BASE_FORMAT, formatOf, writerStamp } = require('./format');

const RUNS_KEPT = 200;
/* The most the logs of a command task's runs take in all. */
const LOGS_MAX = 256 * 1024 * 1024;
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
/* How many runs a page of a task's history has. */
const HISTORY_PAGE = 50;
const MONTH_RE = /^\d{4}-\d{2}\.jsonl$/;
/* The record a line of a month file names, which historyLine() writes first. */
const LINE_KEY = /^\{"k":"(\d{1,16}-\d{1,6})"/;
/* A month file is some megabytes for a task that runs every minute; one far larger is not one of them. */
const MONTH_MAX = 512 * 1024 * 1024;
const DAY_MS = 24 * 3600e3;
/* The states of a wake whose message may still go: a record in one keeps its file and its log. */
const WAKE_HELD = Object.freeze(['queued', 'handing', 'pending', 'held']);
/* The last instant whose UTC month toISOString() writes with four digits of year. */
const LAST_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

/* The UTC month of instant `t`, as a month file is named: "2026-12". */
const monthOf = (t) => new Date(Math.min(Math.max(Number(t) || 0, 0), LAST_MS)).toISOString().slice(0, 7);

/* Record `doc` of slot `slot`, number `n`, as one line of a month file in format `f` (its task's): `k` its name first,
   then `f`, then its fields but those that are only the files' own (seen, format, writer) and those empty, with
   `engine` the agent of the conversation it started. Of a command's run (`command`), the line keeps what the history
   shows of it and leaves out the tail of its output, the log's path and the fingerprint of its files, which go with the
   record's file (the log is removed with it), and its empty fields; a wake's message is left out the same way. */
function historyLine(slot, n, doc, f = BASE_FORMAT) {
  const out = { k: `${slot}-${n}`, f, slot, n };
  for (const [key, v] of Object.entries(doc && typeof doc === 'object' ? doc : {})) {
    if (['k', 'f', 'slot', 'n', 'engine', 'seen', 'format', 'writer'].includes(key) || v === null || v === undefined || v === '' || v === false || v === 0) continue;
    out[key] = v;
  }
  if (out.command && typeof out.command === 'object') {
    const c = {};
    /* Its empty fields go as the record's own do, but its exit code, which 0 is one of. */
    for (const [key, v] of Object.entries(out.command)) {
      if (['tail', 'cut', 'log', 'fingerprint'].includes(key) || (key !== 'exitCode' && (v === null || v === undefined || v === '' || v === false || v === 0))) continue;
      c[key] = v;
    }
    c.logGone = true;
    out.command = c;
  }
  if (out.wake && typeof out.wake === 'object') { const w = Object.assign({}, out.wake); delete w.payload; out.wake = w; }
  const conv = typeof out.conversationKey === 'string' ? out.conversationKey : '';
  if (conv.indexOf(':') > 0) out.engine = conv.slice(0, conv.indexOf(':'));
  return JSON.stringify(out);
}

/* The record a line names, as a record reads: { slot, n, ... } without `k` and `f`; null for a line that is not one. */
function lineDoc(line) {
  let v = null;
  try { v = JSON.parse(line); } catch (_) { return null; }
  if (!v || typeof v !== 'object' || Array.isArray(v) || !Number.isSafeInteger(v.slot) || !Number.isSafeInteger(v.n) || v.k !== `${v.slot}-${v.n}`) return null;
  const doc = Object.assign({}, v);
  delete doc.k; delete doc.f;
  return doc;
}

/* The text of month file `file`, '' when there is none, it is a link, or it is not one. */
function readText(file) {
  let fd = -1;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | NOFOLLOW);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > MONTH_MAX) return '';
    return fs.readFileSync(fd, 'utf8');
  } catch (_) { return ''; } finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
}

/* Adds `line` at the end of `file`, made readable by its owner only, with one write(): two hosts that add at once each
   add a whole line. A file whose last line was cut short (a write that stopped) has that line ended first, so that the
   one added stands on its own. A link in the file's place is not followed. */
function appendLine(file, line) {
  let fd = -1;
  try {
    fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_APPEND | fs.constants.O_CREAT | NOFOLLOW, 0o600);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error(`${file} is not a file`);
    let lead = '';
    if (st.size > 0) {
      const last = Buffer.alloc(1);
      if (fs.readSync(fd, last, 0, 1, st.size - 1) === 1 && last[0] !== 0x0a) lead = '\n';
    }
    const buf = Buffer.from(`${lead}${line}\n`, 'utf8');
    if (fs.writeSync(fd, buf, 0, buf.length) !== buf.length) throw new Error(`${file}: the line was written in part`);
  } finally { if (fd >= 0) { try { fs.closeSync(fd); } catch (_) { /* closed */ } } }
}

/* The lines of month file `file` that name a record, the first line of each record alone: [{ k, line }], in the
   file's order, oldest first. A line cut short, or not one this store writes, is left out. */
function monthLines(file) {
  const out = [];
  const seen = new Set();
  for (const line of readText(file).split('\n')) {
    const m = LINE_KEY.exec(line);
    if (!m || !line.endsWith('}') || seen.has(m[1])) continue;
    seen.add(m[1]);
    out.push({ k: m[1], line });
  }
  return out;
}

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
  writeAtomic(file, `${JSON.stringify(value, null, 1)}\n`, 0o600);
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
  const historyOf = (id) => path.join(tasks, `${id}.history`);
  const runningOf = (id) => path.join(tasks, `${id}.running`);
  /* The texts of a model's command's files as the user approved them, and as the window shows them for approval
     (src/schedules/model-command.js saveCopies). */
  const approvedOf = (id) => path.join(tasks, `${checkId(id)}.approved`);
  const proposedOf = (id) => path.join(tasks, `${checkId(id)}.proposed`);
  /* The count of records of each month file read, by its path: { size, mtimeMs, count }, good while those stay. */
  const counted = new Map();
  const archive = path.join(root, 'archive');
  const archiveOf = (id) => path.join(archive, `${id}.json`);
  const temps = path.join(root, 'temps');
  const tempsOf = (id) => path.join(temps, `${id}.json`);
  const stamped = (doc, f) => Object.assign({}, doc, { format: f, writer: writerStamp(opts.info, now()) });
  /* The format the files of task `id` are written in: its definition's; for a list that outlives the task (archive/,
     temps/), the one that list was written in. */
  const formatFor = (id, file) => {
    const t = readJson(fileOf(id));
    if (t) return formatOf(t);
    const was = file ? readJson(file) : null;
    return was && Number.isInteger(was.format) && was.format >= BASE_FORMAT && was.format <= FORMAT ? was.format : BASE_FORMAT;
  };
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
    const off = { enabled: false, runInBackground: false, autostart: null, newConversations: false, commands: false, deleteAfterMinutes: TEMP_MINUTES,
      removeOneTimeAfterDays: REMOVE_DAYS, tooNew: false };
    const st = (() => { try { return fs.lstatSync(root); } catch (_) { return null; } })();
    if (!st || st.isSymbolicLink() || !st.isDirectory()) return off;
    const doc = readJson(path.join(root, 'enabled.json'));
    if (!doc) return off;
    if (require('./format').tooNew(doc)) return Object.assign({}, off, { tooNew: true });
    return { enabled: doc.enabled === true, runInBackground: doc.runInBackground !== false, autostart: typeof doc.autostart === 'boolean' ? doc.autostart : null,
      newConversations: doc.newConversations === true, commands: doc.commands === true, deleteAfterMinutes: minutesOf(doc.deleteAfterMinutes),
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
  const putTask = (doc) => { const v = stamped(doc, formatOf(doc)); writeJson(fileOf(checkId(doc.id)), v); return v; };
  const putState = (id, doc) => { const v = stamped(doc, formatFor(checkId(id))); writeJson(stateOf(id), v); return v; };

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

  /* The records of task `id`'s run of slot `slot`, oldest first: those in the month files too, for a slot no newer
     than the oldest record file. */
  function runsOfSlot(id, slot) {
    if (!readable(id) || !realDirs(runsOf(id))) return [];
    let names = [];
    try { names = fs.readdirSync(runsOf(id)); } catch (_) { return []; }
    const out = [];
    let oldest = Infinity;
    for (const n of names) {
      const m = RUN_RE.exec(n);
      if (!m) continue;
      if (Number(m[1]) < oldest) oldest = Number(m[1]);
      if (Number(m[1]) !== slot) continue;
      const doc = readJson(path.join(runsOf(id), n));
      if (doc) out.push({ slot, n: Number(m[2]), doc });
    }
    if (slot <= oldest) for (const r of pushedOut(id, slot)) if (!out.some((o) => o.n === r.n)) out.push(r);
    return out.sort((a, b) => a.n - b.n);
  }

  /* The month files of task `id`, oldest first: their names. */
  function monthNames(id) {
    if (!realDirs(historyOf(id))) return [];
    let names = [];
    try { names = fs.readdirSync(historyOf(id)); } catch (_) { return []; }
    return names.filter((n) => MONTH_RE.test(n)).sort();
  }

  /* The records of slot `slot` in task `id`'s month files: [{ slot, n, doc }]. A record ends no sooner than its slot,
     so the months before the slot's (less a day, for a clock put back) are not read. */
  function pushedOut(id, slot) {
    const from = monthOf(slot - DAY_MS);
    const lead = `{"k":"${slot}-`;
    const out = [];
    for (const name of monthNames(id)) {
      if (name.slice(0, 7) < from) continue;
      for (const line of readText(path.join(historyOf(id), name)).split('\n')) {
        if (!line.startsWith(lead)) continue;
        const doc = lineDoc(line);
        if (doc && doc.slot === slot && !out.some((o) => o.n === doc.n)) out.push({ slot, n: doc.n, doc });
      }
    }
    return out;
  }

  /* Writes record `n` of slot `slot` of task `id`, then pushes the oldest records past RUNS_KEPT out to the history. */
  function putRun(id, slot, n, doc) {
    checkId(id);
    safeDir(runsOf(id));
    const v = stamped(doc, formatFor(id));
    writeJson(path.join(runsOf(id), `${Math.floor(slot)}-${Math.floor(n)}.json`), v);
    prune(id);
    return v;
  }

  /* Pushes the oldest records of task `id` past `keep` out of their files into its month files: the line first, then
     the file; one that has not ended keeps its file. A line that cannot be written leaves the records as they are. */
  function prune(id, keep = RUNS_KEPT) {
    const all = runs(id);
    let over = all.length - keep;
    for (const r of all) {
      if (over <= 0) break;
      /* A run under way, and one whose result still waits to reach its conversation, keep their files. */
      if (r.doc.outcome === 'dispatched' || (r.doc.wake && typeof r.doc.wake === 'object' && WAKE_HELD.includes(r.doc.wake.state))) continue;
      try {
        safeDir(historyOf(id));
        const at = Number(r.doc.endedAt) > 0 ? Number(r.doc.endedAt) : Number(r.doc.dispatchedAt) || Number(r.doc.claimedAt) || r.slot;
        appendLine(path.join(historyOf(id), `${monthOf(at)}.jsonl`), historyLine(r.slot, r.n, r.doc, formatFor(id)));
      } catch (_) { return; }
      try { fs.unlinkSync(path.join(runsOf(id), `${r.slot}-${r.n}.json`)); } catch (_) { /* another host pushed it out */ }
      try { fs.unlinkSync(path.join(runsOf(id), `${r.slot}-${r.n}.log`)); } catch (_) { /* none, or gone already */ }
      over--;
    }
  }

  /* Keeps the logs of task `id` under `max` bytes in all: the oldest go first, each one's record then saying it is gone;
     a run under way, and one whose result still waits to reach its conversation, keep their logs. */
  function capLogs(id, max = LOGS_MAX) {
    if (!readable(id) || !realDirs(runsOf(id))) return 0;
    const logs = [];
    for (const r of runs(id)) {
      const f = path.join(runsOf(id), `${r.slot}-${r.n}.log`);
      let st = null;
      try { st = fs.lstatSync(f); } catch (_) { continue; }
      if (st.isFile()) logs.push({ r, f, size: st.size });
    }
    let total = logs.reduce((a, x) => a + x.size, 0);
    let gone = 0;
    for (const x of logs) {
      if (total <= max) break;
      if (x.r.doc.outcome === 'dispatched' || (x.r.doc.wake && typeof x.r.doc.wake === 'object' && WAKE_HELD.includes(x.r.doc.wake.state))) continue;
      try { fs.unlinkSync(x.f); } catch (_) { continue; }
      total -= x.size;
      gone++;
      const doc = Object.assign({}, x.r.doc, { command: Object.assign({}, x.r.doc.command, { logGone: true }) });
      delete doc.format; delete doc.writer;
      try { writeJson(path.join(runsOf(id), `${x.r.slot}-${x.r.n}.json`), stamped(doc, formatFor(id))); } catch (_) { /* the record still names it */ }
    }
    return gone;
  }

  /* The count of records month file `file` names, read again only once it changed. */
  function countOf(file) {
    let st = null;
    try { st = fs.lstatSync(file); } catch (_) { counted.delete(file); return 0; }
    if (!st.isFile()) return 0;
    const had = counted.get(file);
    if (had && had.size === st.size && had.mtimeMs === st.mtimeMs) return had.count;
    const count = monthLines(file).length;
    counted.set(file, { size: st.size, mtimeMs: st.mtimeMs, count });
    return count;
  }

  /* Page `page` (from 1) of task `id`'s history, newest first, the page numbers standing on `anchor` runs (0 for all
     there are): { rows, total, anchor, newer, page, pages, size }, `rows` records as runs() reads them, each with its
     slot and number, `newer` the runs newer than the anchor. A page past the last is the last. */
  function history(id, { page = 1, anchor = 0 } = {}) {
    const size = HISTORY_PAGE;
    if (!readable(id)) return { rows: [], total: 0, anchor: 0, newer: 0, page: 1, pages: 1, size };
    const files = [];
    if (realDirs(runsOf(id))) {
      let names = [];
      try { names = fs.readdirSync(runsOf(id)); } catch (_) { names = []; }
      for (const n of names) { const m = RUN_RE.exec(n); if (m) files.push({ slot: Number(m[1]), n: Number(m[2]) }); }
    }
    files.sort((a, b) => b.slot - a.slot || b.n - a.n);
    const months = monthNames(id).reverse().map((name) => ({ file: path.join(historyOf(id), name), count: 0 }));
    for (const m of months) m.count = countOf(m.file);
    const total = files.length + months.reduce((sum, m) => sum + m.count, 0);
    const at = Number.isSafeInteger(anchor) && anchor > 0 && anchor <= total ? anchor : total;
    const pages = Math.max(1, Math.ceil(at / size));
    const p = Math.min(pages, Math.max(1, Math.floor(Number(page)) || 1));
    const newer = total - at;
    const from = newer + (p - 1) * size, to = Math.min(total, from + size);
    const rows = [];
    for (let i = from; i < Math.min(to, files.length); i++) {
      const doc = readJson(path.join(runsOf(id), `${files[i].slot}-${files[i].n}.json`));
      if (!doc) continue;
      const row = Object.assign({}, doc, { slot: files[i].slot, n: files[i].n });
      delete row.format; delete row.writer;
      rows.push(row);
    }
    /* A record whose file is still there is read from it, not from its line. */
    const inFiles = new Set(files.map((f) => `${f.slot}-${f.n}`));
    let start = files.length;
    for (const m of months) {
      if (start >= to) break;
      const end = start + m.count;
      if (end > from) {
        const lines = monthLines(m.file).reverse();
        for (let j = Math.max(0, from - start); j < Math.min(m.count, to - start); j++) {
          const x = lines[j];
          if (!x || inFiles.has(x.k)) continue;
          const doc = lineDoc(x.line);
          if (doc) rows.push(doc);
        }
      }
      start = end;
    }
    return { rows, total, anchor: at, newer, page: p, pages, size };
  }

  /* Removes every file of task `id`: its definition first, so that it is no longer listed; its history with its
     records, the logs among them. `keepClaim` leaves its claim folder, in which a command's keeper still writes. */
  function remove(id, { keepClaim = false } = {}) {
    checkId(id);
    for (const f of [fileOf(id), stateOf(id)]) { try { fs.unlinkSync(f); } catch (_) { /* none */ } }
    for (const d of [runsOf(id), historyOf(id), approvedOf(id), proposedOf(id), ...(keepClaim ? [] : [runningOf(id)])]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) { /* left */ } }
    for (const f of [...counted.keys()]) if (path.dirname(f) === historyOf(id)) counted.delete(f);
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
    writeJson(archiveOf(id), stamped({ task: id, keys: list }, formatFor(id, archiveOf(id))));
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
    writeJson(tempsOf(id), stamped({ task: id, items: list }, formatFor(id, tempsOf(id))));
  }

  return { root, tasks, ready, enabled, ids, task, state, putTask, putState, runs, runsOfSlot, putRun, prune, capLogs, history, remove, claim, claimOf, heartbeat, release, takeOver,
    archiveDue, putArchive, addArchive, tempsAll, putTemps, paths: { fileOf, stateOf, runsOf, historyOf, runningOf, archiveOf, tempsOf, approvedOf, proposedOf } };
}

module.exports = { createStore, readJson, writeJson, safeDir, RUNS_KEPT, LOGS_MAX, REMOVE_DAYS, HISTORY_PAGE, ID_RE, TEMP_MINUTES };
