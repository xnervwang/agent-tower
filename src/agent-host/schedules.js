// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks, as a module of the conversation host (host.js deps.modules, beside modules.js): the core of
 * src/schedules/scheduler.js over the files of src/schedules/store.js, run whenever the host runs and the windows' switch
 * is on (<base>/schedules/enabled.json, which a window writes from agentTower.chat.scheduledTasks and
 * agentTower.chat.runInBackground). Unlike modules.js it does not wait for a window's 'modules.run'.
 *
 * Requests (module-api.js handle), each made by the user through a window:
 *
 *   schedules.list { folder? }            { tasks: [{ task, state, lastRuns, unseen, readOnly, next, running, queued }],
 *                                         on, machine }: `lastRuns` the latest five records, newest first; `unseen`
 *                                         how many ended records the user has not seen; `readOnly` 'format-newer' or
 *                                         'machine-other' for a task this host shows and leaves alone, else null;
 *                                         `next` the next three runs ({ slot, at }) of an active one; `folder` keeps
 *                                         those whose target is in that folder
 *   schedules.create { task }             { id } or { refused }
 *   schedules.update { id, revision, patch }   { revision }, { conflict: the current revision } or { refused }
 *   schedules.delete { id }               { deleted: true } or { refused }
 *   schedules.pause / resume { id }       { state } or { refused }
 *   schedules.runNow { id }               { runId } or { refused }: refused while the task waits for approval
 *   schedules.approve / reject { id, revision }   { state }, { conflict } or { refused }
 *   schedules.pauseAll {}                 { paused: n }
 *   schedules.markSeen { id, runIds }     {}
 *
 * Every change of a task, its state or its records is told to the windows as the module event schedules.changed { id }
 * (moduleApi() emit), for them to read that task again.
 *
 * A run is handed to dispatch(task, run, api), which opts.dispatch or setDispatch() replace; until the delivery is
 * written, the default records the run as done (reason dispatch-stub) and touches no conversation. A target
 * conversation counts as gone when the session table (module-api.js sessions(), after a fresh listing) lists
 * conversations of its agent and not it; with no conversation of that agent listed, or LIST_CUT_AT or more of them (a
 * list that long may have been cut short, as Codex's is), that cannot be told and the run goes on.
 *
 * The module returns { holdsHost(), onHoldsHost(fn), setDispatch(fn), targetGone(task), scheduler, requests, dispose() }: holdsHost() is true
 * while the switch is on and a task of this machine is active, approved and set to run with VS Code closed, or a run
 * is waiting or under way, for host.js not to end as idle then; fn(holding) hears each change of it.
 *
 * The models' requests: the scheduled-task tools of the conversations (schedule_* in Codex and OpenCode,
 * schedule-task.py in Claude Code) write theirs into <base>/schedules/requests/, which schedule-requests.js takes, the
 * calls behind them confirmed from the conversations' own events (checks.js createScheduleChecks()). What the host knows
 * of the conversation that asks fills the task's target and the user's fields: its folder and title from the host's
 * record of it (moduleApi record(), else the session table), its folder's trust from what the windows recorded
 * (trust.js trustOf(): untrusted refuses, unknown is kept as not trusted), and its permission mode from
 * opts.permissionOf(key), '' while nothing gives it.
 *
 * opts: base (dirs.js folder), info ({ build, version, installed } of this host, for the writer stamps), dispatch, log,
 * permissionOf(key), and for the checks now, timers, machine, machineLabel, alive, limits, confirmMs, pollMs,
 * requestPollMs, trustOf.
 *
 * No editor API here.
 */
const path = require('path');
const { createStore } = require('../schedules/store');
const { createScheduler } = require('../schedules/scheduler');
const { createScheduleChecks } = require('./checks');
const { createScheduleRequests } = require('./schedule-requests');

const LIST_CUT_AT = 100;

function create(opts = {}) {
  return (api) => {
    const say = (l) => { try { (opts.log || api.log)(l); } catch (_) { /* not logged */ } };
    const store = createStore({ base: opts.base || require('./dirs').home(), info: opts.info, now: opts.now });
    const holders = new Set();

    async function targetGone(task) {
      const t = task.target || {};
      try { if (typeof api.relist === 'function') await api.relist(); } catch (_) { /* the rows listed before */ }
      let rows = [];
      try { rows = api.sessions() || []; } catch (_) { return null; }
      const mine = rows.filter((r) => r && r.engine === t.engine);
      if (!mine.length || mine.length >= LIST_CUT_AT) return null;
      return !mine.some((r) => r.sessionId === t.sessionId || (typeof api.hostKeyOf === 'function' && api.hostKeyOf(r.sourceId, r.sessionId) === t.key));
    }

    const scheduler = createScheduler({
      store,
      now: opts.now,
      timers: opts.timers,
      dispatch: opts.dispatch,
      context: api,
      targetGone: opts.targetGone || targetGone,
      machine: opts.machine,
      machineLabel: opts.machineLabel,
      alive: opts.alive,
      limits: opts.limits,
      log: say,
      emit: (id) => { if (typeof api.emit === 'function') api.emit('schedules.changed', { id }); },
      onHold: (h) => { for (const fn of [...holders]) { try { fn(h); } catch (_) { /* the others still hear it */ } } },
    });

    const user = { kind: 'user' };
    const subs = [
      api.handle('schedules.list', (a) => scheduler.list(a || {})),
      api.handle('schedules.create', (a) => scheduler.create(a || {}, user)),
      api.handle('schedules.update', (a) => scheduler.update(a || {}, user)),
      api.handle('schedules.delete', (a) => scheduler.remove(a || {})),
      api.handle('schedules.pause', (a) => scheduler.pause(a || {})),
      api.handle('schedules.resume', (a) => scheduler.resume(a || {})),
      api.handle('schedules.runNow', (a) => scheduler.runNow(a || {})),
      api.handle('schedules.approve', (a) => scheduler.approve(a || {})),
      api.handle('schedules.reject', (a) => scheduler.reject(a || {})),
      api.handle('schedules.pauseAll', () => scheduler.pauseAll()),
      api.handle('schedules.markSeen', (a) => scheduler.markSeen(a || {})),
    ];
    /* What the host knows of the conversation behind a model's request. */
    const trustOf = opts.trustOf || ((p) => require('./trust').trustOf(p, { base: path.dirname(store.root) }));
    function conversationOf(key) {
      let rec = null;
      try { rec = typeof api.record === 'function' ? api.record(key) : null; } catch (_) { rec = null; }
      let row = null;
      if (!rec) { try { row = (api.sessions() || []).find((r) => r && typeof api.hostKeyOf === 'function' && api.hostKeyOf(r.sourceId, r.sessionId) === key) || null; } catch (_) { row = null; } }
      const cwd = String((rec && rec.cwd) || (row && row.cwd) || '');
      const title = String((rec && rec.title) || (row && row.title) || '');
      let permission = '';
      try { permission = typeof opts.permissionOf === 'function' ? String(opts.permissionOf(key) || '') : ''; } catch (_) { permission = ''; }
      let t = { state: 'unknown', of: '' };
      try { if (cwd && path.isAbsolute(cwd)) t = trustOf(cwd); } catch (_) { t = { state: 'unknown', of: '' }; }
      const trust = { trusted: t.state === 'trusted', realPath: String(t.of || ''), at: (opts.now || Date.now)() };
      return { cwd: path.isAbsolute(cwd) ? cwd : '', title, permission, trust, trusted: t.state === 'untrusted' ? false : t.state === 'trusted' ? true : null };
    }
    const checks = createScheduleChecks(api, { confirmMs: opts.confirmMs, pollMs: opts.pollMs, log: say });
    const requests = createScheduleRequests({
      dir: path.join(store.root, 'requests'),
      scheduler,
      confirm: (key, op, call, details) => {
        const i = key.indexOf(':');
        return checks.madeRequest(key.slice(i + 1), key.slice(0, i), op, call, details);
      },
      conversationOf,
      enabled: () => store.enabled().enabled === true,
      now: opts.now,
      log: say,
      pollMs: opts.requestPollMs,
      onSweep: () => checks.forget(),
    });
    requests.start();

    /* The folders are made by the first task; one a window made for its switch is checked now. */
    const why = require('fs').existsSync(store.root) ? store.ready() : '';
    if (why) say(`scheduled tasks: ${store.root} cannot be used: ${why}`);
    scheduler.start();

    return {
      scheduler,
      requests,
      targetGone,
      holdsHost: () => scheduler.holdsHost(),
      onHoldsHost(fn) { holders.add(fn); return { dispose: () => holders.delete(fn) }; },
      setDispatch: (fn) => scheduler.setDispatch(fn),
      dispose() {
        for (const s of subs) s.dispose();
        holders.clear();
        requests.dispose();
        checks.dispose();
        scheduler.stop();
      },
    };
  };
}

module.exports = { create, LIST_CUT_AT };
