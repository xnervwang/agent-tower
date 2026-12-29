// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which conversations a scheduled task will wake, for the supervisors (src/supervisors/notices.js): a conversation
 * with something of its own to wake it (`alarm`) gets no notice that it stopped 20 minutes ago with rows in progress,
 * nor that its rows wait on something outside it, as with a scheduled prompt of its own or a wake-up. Its supervisor
 * hears from it when the task runs.
 *
 * A task counts while the scheduler would run it (src/schedules/scheduler.js): the windows' switch on (enabled.json,
 * with runInBackground), the task of this machine and of a format this build reads, sending to an existing
 * conversation, active, approved at its current revision, and not past its expiresAt. Its target conversation is the
 * one it wakes. A task that runs a command counts only while command tasks run (enabled.json commands) and when it wakes
 * its conversation every time (wake.when always): one that wakes it only when its command fails or prints something
 * may never wake it, and its supervisor should hear that it stopped. The files are read (store.js), never written, at
 * most once every cacheMs.
 *
 * has(sourceId, sessionId) says whether a task wakes that conversation of the session list; mark(rows) gives rows of
 * the session table ({ sourceId, sessionId, ... }) with `alarm` true on each one a task wakes, the rows unchanged and
 * the same objects otherwise. Window and host both use this; no editor API here.
 */
const { createStore } = require('./store');
const { tooNew, unknownNeeds } = require('./format');

const CACHE_MS = 5000;
/* The engine of a source id, as the conversation host names it in its keys (src/agent-host/module-api.js). */
const engineOf = (sourceId) => require('../engines/registry').engineOfSource(sourceId);

/* deps: base (the host's folder, src/agent-host/dirs.js home()), machine (src/schedules/machine.js machineId() when
   left out), now(), cacheMs. */
function createWakes(deps = {}) {
  const now = deps.now || Date.now;
  const cacheMs = deps.cacheMs === undefined ? CACHE_MS : deps.cacheMs;
  let store = null;
  let machine = deps.machine || '';
  let held = null;
  let at = -Infinity;

  function read() {
    const out = new Set();
    if (!store) store = createStore({ base: deps.base || require('../agent-host/dirs').home() });
    const sw = store.enabled();
    if (!sw.enabled || !sw.runInBackground) return out;
    if (!machine) machine = require('./machine').machineId();
    const t = now();
    for (const id of store.ids()) {
      const task = store.task(id);
      const state = store.state(id);
      if (!task || !state || tooNew(task) || tooNew(state) || unknownNeeds(task).length || String(task.machine || '') !== machine) continue;
      const target = task.target || {};
      if (target.kind !== 'conversation' || typeof target.key !== 'string' || !target.key) continue;
      if (task.kind === 'command' && !(sw.commands === true && task.wake && task.wake.when === 'always')) continue;
      if (state.status !== 'active') continue;
      if (!(task.approval && task.approval.state === 'approved' && task.approval.revision === task.revision)) continue;
      if (task.expiresAt && t >= Number(task.expiresAt)) continue;
      out.add(target.key);
    }
    return out;
  }

  /* The host keys of the conversations the tasks wake. */
  function keys() {
    if (!held || now() - at >= cacheMs) {
      try { held = read(); } catch (_) { held = new Set(); }
      at = now();
    }
    return held;
  }

  const has = (sourceId, sessionId) => {
    const e = engineOf(sourceId);
    return !!e && !!sessionId && keys().has(`${e}:${sessionId}`);
  };
  const mark = (rows) => (Array.isArray(rows) ? rows.map((r) => (r && r.alarm !== true && has(r.sourceId, r.sessionId) ? Object.assign({}, r, { alarm: true }) : r)) : rows);

  return { keys, has, mark };
}

module.exports = { createWakes, engineOf, CACHE_MS };
