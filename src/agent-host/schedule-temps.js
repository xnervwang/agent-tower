// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The temporary conversations that the runs of a scheduled task start (a task whose target is a new conversation,
 * `temporary`, docs/scheduled-tasks-new-conversations.md), kept by the conversation host, which runs them, from the
 * moment a run starts one until it is deleted or a window makes it the user's. Nobody watches such a conversation, and
 * a task that runs every hour starts one every hour, so the rules of the temporary conversations the user starts
 * (docs/temporary-conversations.md) hold with these changes while no window has shown it:
 *
 *   registered  at once, in the session list's record of the project of the task's folder (src/session-store.js, the
 *               record a window on that folder keeps, which every window reads for its temporary ones, tempsIn), as
 *               `by: 'schedule'`: every window leaves it out of the Conversations list, its tab carries the hourglass
 *               once opened, and the windows leave its countdown and its deletion to this host (src/session-list.js).
 *   counted     from the end of its run's turn, not from a tab's closing, as it has none: neither while the run is
 *               under way (the dispatch has not settled it), nor while its turn runs or it waits for the user to
 *               approve or answer something, which nobody would see; the commands and sub-agents a turn left running do
 *               not hold it back, as for any temporary conversation. Its due time is deleteAfterMinutes later
 *               (agentTower.temporaryConversations.deleteAfterMinutes, which the windows write into enabled.json), and
 *               goes into its record with its closing time and title, which the host reads too (closed-temps.js): from
 *               then it takes no message and a turn it starts with no window is stopped (host.js). Nobody is told: a
 *               notice for each run would be too many. The Scheduled tasks view says the time left on the run.
 *   deleted     once due, by this host (temp-delete.js), whether or not a window is open, unless a window shows it at
 *               that moment; its record in the session list then goes, as a window drops one it deleted. One whose run
 *               sent it nothing is due at once, as an unused temporary conversation is.
 *   the user's  once a window shows it (Open Conversation on its run), the window changes its record to the user's
 *               (`by: 'user'`) and cancels the countdown; from then it goes by the usual rules, and this host leaves
 *               it to the windows, only noting from its record whether the user kept it or it was deleted.
 *
 * The temporary conversations a supervisor opens in the conversation host (host-supervisors.js open) are kept by a
 * keeper of their own, made with `by: 'supervisorHost'` and `reopen`: the same rules, with these changes, as a
 * supervisor goes on with such a conversation after its first turn. Its countdown is not its closing: its record keeps
 * no closing time, so that it takes the supervisor's messages and runs their turns with no window, and a turn or a
 * message after the countdown began cancels it, to start again once that turn ends. close(key) closes it (the
 * supervisor's --close of one with no tab): its closing time goes into its record from the end of its turn, and from
 * then it is a closed temporary conversation counting down, as a scheduled run's is.
 *
 * Deleting the task deletes those counting down at once, and one still in its turn once that turn ends; one the user
 * has made theirs is left. The previous run's conversation holds the next run back (blocks()) while its turn runs or it
 * waits for the user, and while it is the user's and still runs; once counted down, deleted or kept, it does not.
 *
 * What it keeps is on disk, per task, in <base>/schedules/temps/<id>.json (store.js tempsAll, putTemps), so that a host
 * started later goes on with each one, and the view can say what became of a run's conversation (runState()). An item:
 * { key, id, engine, sourceId, cwd, project, task, runId, state, addedAt, endedAt, deleteAt, title, taskGone, retryAt,
 * deletedAt }, `state` running (the host's, its turn not over), counting (the host's), opened (the user's), kept or
 * deleted. Those ended are kept, the latest FINAL_KEPT of each task, for the view; a task's list goes once the task is
 * gone and all of it has ended, as the next host finds it. Of a run older than those, which only the task's whole
 * history keeps, runStateOf() tells from the session list's record of its conversation: that record goes when the
 * conversation is deleted, by this host or a window, and stays, its mark taken off, when the user keeps it.
 *
 * It holds the host (holds(), onHolds(fn)) while it has one of its own to count down or delete, for host.js not to
 * end as idle while no window is open and leave it undeleted.
 *
 * opts: api (the module API: record(key), sourceIdOf(engine), deleteTemporary(engine, id, { cwd })), store (store.js),
 * shared (the session list's folder, sharedHome()/session-list), now(), graceMs() (the wait once a turn has ended),
 * passMs (how often it looks; 0 for never, as a check passes by hand), retryMs (the wait after a refused delete),
 * timers ({ setTimeout, clearTimeout, setInterval, clearInterval }), emit(taskId) (a task's runs read otherwise now),
 * log(line); by (the record's `by`, 'schedule' unless given), reopen (see above), label (the log's first words).
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const sessionStore = require('../session-store');
const { sharedHome } = require('../files');

const PASS_MS = 15e3;
const RETRY_MS = 60e3;
const GRACE_MS = 10 * 60e3;
const FINAL_KEPT = 200;
const FINAL = Object.freeze(['kept', 'deleted']);
const STATES = Object.freeze(['running', 'counting', 'opened', 'kept', 'deleted']);
/* A conversation in its turn, or waiting in it for the user: the turn is not over. */
const IN_TURN = Object.freeze(['working', 'waiting']);
/* One that still runs, as the next run of a task that starts new conversations looks at it. */
const STILL_RUNS = Object.freeze(['working', 'waiting', 'background']);

const ms = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0);
const str = (v, max = 4096) => (typeof v === 'string' ? v.slice(0, max) : '');
/* An item as it is kept, from what a file or a caller gave. */
function itemOf(x) {
  return { key: str(x.key, 260), id: str(x.id, 200), engine: str(x.engine, 40), sourceId: str(x.sourceId, 80), cwd: str(x.cwd), project: str(x.project, 40),
    task: str(x.task, 20), runId: str(x.runId, 60), state: STATES.includes(x.state) ? x.state : 'running', addedAt: ms(x.addedAt), endedAt: ms(x.endedAt),
    deleteAt: ms(x.deleteAt), title: str(x.title, 200), taskGone: x.taskGone === true, retryAt: ms(x.retryAt), deletedAt: ms(x.deletedAt),
    ...(x.closed === true ? { closed: true } : {}) };
}

function createScheduleTemps(opts = {}) {
  const api = opts.api || {};
  const store = opts.store;
  const now = opts.now || Date.now;
  const timers = opts.timers || { setTimeout, clearTimeout, setInterval, clearInterval };
  const shared = opts.shared || path.join(sharedHome(), sessionStore.STORE_DIR);
  const label = typeof opts.label === 'string' && opts.label ? opts.label : 'scheduled tasks';
  const say = (l) => { try { if (opts.log) opts.log(`${label}: ${l}`); } catch (_) { /* not logged */ } };
  const by = typeof opts.by === 'string' && opts.by ? opts.by : 'schedule';
  const reopen = opts.reopen === true;
  const safe = (fn, d = null) => { try { return fn(); } catch (_) { return d; } };
  const graceMs = () => { const v = Number(safe(() => (typeof opts.graceMs === 'function' ? opts.graceMs() : GRACE_MS), GRACE_MS)); return v > 0 ? v : GRACE_MS; };
  const retryMs = Number(opts.retryMs) > 0 ? Number(opts.retryMs) : RETRY_MS;
  const passMs = opts.passMs === undefined ? PASS_MS : Number(opts.passMs) || 0;

  /* task id -> its items; read once, written on each change. */
  const lists = new Map();
  for (const { id, items } of safe(() => store.tempsAll(), []) || []) {
    const list = items.map(itemOf).filter((x) => x.key && x.id && x.engine && x.project);
    /* A task gone with all of its conversations ended: nothing left to show or do. */
    if (list.every((x) => FINAL.includes(x.state)) && list.every((x) => x.taskGone)) { safe(() => store.putTemps(id, [])); continue; }
    if (list.length) lists.set(id, list);
  }
  /* The keys whose run is still under way in this host, as the dispatch has not settled them. */
  const starting = new Set();
  /* project key -> the session list's store of that project, kept while this runs so that a write the lock held back
     is tried again. */
  const records = new Map();
  const holders = new Set();
  let held = null;
  let closed = false;

  const storeOf = (project) => {
    let s = records.get(project);
    if (!s) { s = sessionStore.createStore({ dir: shared, key: project, now, log: say }); records.set(project, s); }
    return s;
  };
  /* Closed while counting down; with `reopen`, only once close() closed it. */
  const closedNow = (it) => it.state === 'counting' && (!reopen || it.closed === true);
  const valueOf = (it) => ({ by, addedAt: it.addedAt, closedAt: closedNow(it) ? it.endedAt : 0, deleteAt: closedNow(it) ? it.deleteAt : 0,
    ...(it.title ? { title: it.title } : {}) });
  function writeRecord(it) {
    try { const s = storeOf(it.project); s.setTemp([[it.sourceId, it.id]], valueOf(it)); s.flush(); } catch (e) { say(`the session list's record of ${it.key}: ${(e && e.message) || e}`); }
  }
  function forgetRecord(it) {
    try { const s = storeOf(it.project); s.forget([[it.sourceId, it.id]]); s.flush(); } catch (e) { say(`the session list's record of ${it.key}: ${(e && e.message) || e}`); }
  }
  const recordOf = (it) => safe(() => sessionStore.recordIn(shared, it.project, it.sourceId, it.id), { found: false, temp: null }) || { found: false, temp: null };
  const conv = (key) => safe(() => (typeof api.record === 'function' ? api.record(key) : null));

  function save(taskId) {
    const list = lists.get(taskId) || [];
    const ended = list.filter((x) => FINAL.includes(x.state));
    const keep = ended.length > FINAL_KEPT ? list.filter((x) => !FINAL.includes(x.state) || ended.indexOf(x) >= ended.length - FINAL_KEPT) : list;
    lists.set(taskId, keep);
    try { store.putTemps(taskId, keep); } catch (e) { say(`keeping the temporary conversations of task ${taskId}: ${(e && e.message) || e}`); }
  }
  const emit = (taskId) => { try { if (typeof opts.emit === 'function') opts.emit(taskId); } catch (_) { /* the windows read it later */ } };
  const holds = () => [...lists.values()].some((l) => l.some((x) => x.state === 'running' || x.state === 'counting'));
  function tellHolds() {
    const h = holds();
    if (h === held) return;
    held = h;
    for (const fn of [...holders]) { try { fn(h); } catch (_) { /* the others still hear it */ } }
  }
  function find(key) {
    for (const [taskId, list] of lists) { const it = list.find((x) => x.key === key); if (it) return { taskId, it }; }
    return null;
  }
  let soonTimer = null;
  const soon = () => {
    if (closed || !passMs || soonTimer) return;
    soonTimer = timers.setTimeout(() => { soonTimer = null; pass(); }, 0);
    if (soonTimer && typeof soonTimer.unref === 'function') soonTimer.unref();
  };

  /* A run of task `task` started conversation `made` ({ key, id, engine, cwd }): it is the schedule's temporary one.
     Whether it is kept. */
  function add(task, run, made) {
    const taskId = String((task && task.id) || '');
    const it = itemOf({ key: made.key, id: made.id, engine: made.engine, sourceId: safe(() => api.sourceIdOf(made.engine), '') || made.engine,
      cwd: made.cwd, project: projectOf(made.cwd), task: taskId, runId: (run && run.runId) || '', state: 'running', addedAt: now() });
    if (!it.key || !it.id || !taskId) return false;
    starting.add(it.key);
    const list = (lists.get(taskId) || []).filter((x) => x.key !== it.key);
    list.push(it);
    lists.set(taskId, list);
    writeRecord(it);
    save(taskId);
    say(`task ${taskId}: ${it.key} is a temporary conversation, deleted ${Math.round(graceMs() / 60e3)} minutes after its turn ends unless a window opens it`);
    tellHolds();
    return true;
  }
  /* Closes the conversation of `key` (reopen): its countdown starts now, or once the turn it is in ends, and is not
     cancelled. { deleteAt, inTurn }, deleteAt 0 while the turn runs; null for one not kept here or no longer the host's. */
  function close(key) {
    const f = find(String(key || ''));
    if (!f || FINAL.includes(f.it.state) || f.it.state === 'opened') return null;
    const it = f.it;
    const rec = conv(it.key);
    it.closed = true;
    const inTurn = starting.has(it.key) || (!!rec && IN_TURN.includes(rec.state));
    if (!inTurn && it.state === 'running') {
      const at = now();
      Object.assign(it, { state: 'counting', endedAt: at, deleteAt: at + graceMs(), title: str((rec && rec.title) || it.title, 200) });
    } else if (it.state === 'counting' && !(it.deleteAt > 0)) it.deleteAt = now() + graceMs();
    writeRecord(it);
    save(f.taskId);
    say(`task ${f.taskId}: ${key} is closed; ${inTurn ? 'it is deleted once its turn ends and the wait after it is over' : `it is deleted at ${new Date(it.deleteAt).toISOString()}`}`);
    tellHolds();
    soon();
    return { deleteAt: it.state === 'counting' ? it.deleteAt : 0, inTurn };
  }
  /* The run of `key` is over in this host: its prompt went (`sent`), or the conversation got nothing and goes at once. */
  function settled(key, { sent = false } = {}) {
    starting.delete(key);
    const f = find(key);
    if (!f) return;
    if (!sent && f.it.state === 'running') {
      Object.assign(f.it, { state: 'counting', endedAt: now(), deleteAt: now() });
      writeRecord(f.it);
      save(f.taskId);
      say(`task ${f.taskId}: ${key} was sent nothing; it is deleted now`);
    }
    soon();
  }
  /* Whether the conversation of `key` holds the next run of its task back: true or false, null for one not kept here. */
  function blocks(key) {
    const f = find(String(key || ''));
    if (!f) return null;
    const it = f.it;
    if (FINAL.includes(it.state) || it.state === 'counting') return false;
    const rec = conv(it.key);
    if (it.state === 'running') return starting.has(it.key) || (!!rec && IN_TURN.includes(rec.state));
    const r = recordOf(it);
    if (!r.found || !r.temp || r.temp.closedAt > 0) return false;
    return !!rec && STILL_RUNS.includes(rec.state);
  }
  /* What became of the conversation run `runId` of task `taskId` started: { state, deleteAt }, or null. */
  function runState(taskId, runId) {
    const it = (lists.get(String(taskId || '')) || []).find((x) => x.runId === runId);
    return it ? { state: it.state, deleteAt: it.state === 'counting' ? it.deleteAt : 0, ...(it.deletedAt ? { deletedAt: it.deletedAt } : {}) } : null;
  }
  /* What became of the conversation of run record `run` of task `task`: runState(), else, for a run of a task whose
     conversations are temporary that the keeper no longer has, { state: 'deleted' } when the session list has no record
     of its conversation, null when it has one or the run started none. */
  function runStateOf(task, run) {
    const got = task && run ? runState(task.id, run.runId) : null;
    if (got || !run || !task || !task.target || task.target.temporary !== true) return got;
    const key = String(run.conversationKey || ''), i = key.indexOf(':');
    const sourceId = i > 0 ? safe(() => api.sourceIdOf(key.slice(0, i)), '') : '';
    if (!sourceId) return null;
    const r = safe(() => sessionStore.recordIn(shared, projectOf(task.target.cwd), sourceId, key.slice(i + 1)), null);
    return r && r.found === false ? { state: 'deleted', deleteAt: 0 } : null;
  }
  /* The user deleted task `taskId`. */
  function taskDeleted(taskId) {
    const list = lists.get(String(taskId || ''));
    if (!list) return;
    for (const it of list) {
      if (FINAL.includes(it.state) || it.state === 'opened') { it.taskGone = true; continue; }
      it.taskGone = true;
      if (it.state === 'counting' && it.deleteAt > now()) { it.deleteAt = now(); writeRecord(it); }
    }
    save(String(taskId));
    say(`task ${taskId} deleted: its temporary conversations are deleted, at once or once a turn still running ends`);
    soon();
  }

  /* One look at every conversation not ended. */
  async function once() {
    for (const [taskId, list] of [...lists]) {
      let changed = false;
      for (const it of list) {
        if (closed) return;
        if (FINAL.includes(it.state)) continue;
        const r = recordOf(it);
        if (it.state === 'opened') {
          if (!r.found) { Object.assign(it, { state: 'deleted', deletedAt: now() }); changed = true; say(`task ${taskId}: ${it.key}, which the user had opened, was deleted`); }
          else if (!r.temp) { it.state = 'kept'; changed = true; say(`task ${taskId}: the user kept ${it.key}`); }
          continue;
        }
        /* Made ordinary (Keep in a build that took the record for the user's), or the user's now. */
        if (r.found && !r.temp) { it.state = 'kept'; changed = true; say(`task ${taskId}: ${it.key} was kept`); continue; }
        if (r.temp && r.temp.by !== by) { it.state = 'opened'; changed = true; say(`task ${taskId}: ${it.key} was opened in a window; it is the user's now`); continue; }
        /* A record the lock held back, or one gone from under it: written again as kept here. */
        if (!r.found) writeRecord(it);
        /* With `reopen`, one not closed whose turn runs again, or that was given a message since its countdown began,
           waits again for that turn to end. */
        if (reopen && it.state === 'counting' && it.closed !== true) {
          const rec = conv(it.key);
          if (rec && (IN_TURN.includes(rec.state) || Number(rec.lastUserAt) > it.endedAt)) {
            Object.assign(it, { state: 'running', endedAt: 0, deleteAt: 0, retryAt: 0 });
            changed = true;
            say(`task ${taskId}: ${it.key} has a turn again; its countdown starts again once that turn ends`);
          }
        }
        if (it.state === 'running') {
          if (starting.has(it.key)) continue;
          const rec = conv(it.key);
          if (rec && IN_TURN.includes(rec.state)) continue;
          const at = now();
          Object.assign(it, { state: 'counting', endedAt: at, deleteAt: at + (it.taskGone ? 0 : graceMs()), title: str((rec && rec.title) || it.title, 200) });
          writeRecord(it);
          changed = true;
          say(`task ${taskId}: the turn of ${it.key} has ended; it is deleted ${it.taskGone ? 'now, its task being gone' : `at ${new Date(it.deleteAt).toISOString()}`}`);
        }
        if (it.state === 'counting') {
          if (it.deleteAt > now() || it.retryAt > now()) continue;
          const rec = conv(it.key);
          if (rec && rec.attached > 0) continue;
          let got = null;
          try { got = typeof api.deleteTemporary === 'function' ? await api.deleteTemporary(it.engine, it.id, { cwd: it.cwd }) : { outcome: 'refused', reason: 'the host cannot delete it' }; } catch (e) { got = { outcome: 'failed', reason: String((e && e.message) || e) }; }
          if (got && got.outcome === 'done') {
            Object.assign(it, { state: 'deleted', deletedAt: now(), retryAt: 0 });
            forgetRecord(it);
            say(`task ${taskId}: deleted the temporary conversation ${it.key}`);
          } else {
            it.retryAt = now() + retryMs;
            say(`task ${taskId}: ${it.key} was not deleted (${(got && got.reason) || (got && got.outcome) || 'no answer'}); tried again in ${Math.round(retryMs / 1000)} s`);
          }
          changed = true;
        }
      }
      if (changed) { save(taskId); emit(taskId); }
    }
  }
  let passing = null, again = false;
  function pass() {
    if (closed) return Promise.resolve();
    if (passing) { again = true; return passing; }
    passing = (async () => {
      do { again = false; await once(); } while (again && !closed);
    })().catch((e) => say(`the temporary conversations: ${(e && e.message) || e}`)).finally(() => { passing = null; tellHolds(); });
    return passing;
  }
  const timer = passMs > 0 ? timers.setInterval(() => { pass(); }, passMs) : null;
  if (timer && typeof timer.unref === 'function') timer.unref();
  tellHolds();

  return {
    add,
    close,
    settled,
    blocks,
    runState,
    runStateOf,
    taskDeleted,
    pass,
    holds,
    graceMs,
    onHolds(fn) { holders.add(fn); return { dispose: () => holders.delete(fn) }; },
    dispose() {
      closed = true;
      if (timer) timers.clearInterval(timer);
      if (soonTimer) timers.clearTimeout(soonTimer);
      for (const s of records.values()) { try { s.dispose(); } catch (_) { /* written already */ } }
      records.clear();
      holders.clear();
    },
  };
}

/* The session list's project of a window whose first folder is `cwd`, by its real path as a window has it. */
function projectOf(cwd) {
  let real = String(cwd || '');
  try { real = fs.realpathSync(real); } catch (_) { /* as given */ }
  return sessionStore.projectOf([real]).key;
}

module.exports = { createScheduleTemps, projectOf, PASS_MS, RETRY_MS, FINAL_KEPT };
