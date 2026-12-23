// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which conversations a scheduled task will send its prompt to: those that have the alarm clock (src/title-marks.js
 * withAlarm) before their title in the session list and on their chat tabs, and those the session list's filter
 * Scheduled keeps. This is the one place that decides it; the window (window.js alarms) gives its answer to the
 * session list's rows (src/views.js, src/session-list.js rowView `alarm`), which the row and the filter both read, and
 * to the chat pages for their tabs (src/host.js scheduledTasks.targets).
 *
 * A task counts when it would run: it sends to an existing conversation (target.kind 'conversation'), is active,
 * approved for its current revision, not past its expiry, and has a time to come, which a one-time task whose Run Now
 * is its one run (state.runNowSlot) has not. A task the user or the scheduler paused, one that waits for approval (a
 * model's, new or changed), a rejected one (cancelled), a one-time task that ran, was missed or expired, and a task
 * this window only reads (another machine's, of a newer format, or of an agent this build does not know) do not count.
 * Nor does a task that starts a new conversation each time: it has no conversation to mark. Nothing counts while
 * agentTower.chat.scheduledTasks or agentTower.chat.runInBackground is off, as no task runs then. One conversation
 * that several tasks send to is named once.
 *
 * No dependency on VS Code.
 */

/* A conversation's name here, as a task's target names it: `<engine>:<session id>`; '' without either. */
const keyOf = (engine, sessionId) => (typeof engine === 'string' && engine && typeof sessionId === 'string' && sessionId ? `${engine}:${sessionId}` : '');

/* Whether task `item` of schedules.list's answer ({ task, state, readOnly }) will send to its conversation, at `now`. */
function runs(item, now) {
  const task = item && item.task, state = item && item.state;
  if (!task || !state || item.readOnly) return false;
  const target = task.target;
  if (!target || target.kind !== 'conversation' || !keyOf(target.engine, target.sessionId)) return false;
  if (state.status !== 'active') return false;
  if (!task.approval || task.approval.state !== 'approved' || task.approval.revision !== task.revision) return false;
  if (Number(task.expiresAt) > 0 && Number(task.expiresAt) <= now) return false;
  if (task.schedule && task.schedule.type === 'at' && Number(state.runNowSlot) > 0) return false;
  return true;
}

/* The conversations the tasks of `list` (schedules.list's answer) will send to, as keyOf() names them, sorted, each
   once; none with `on` (agentTower.chat.scheduledTasks) or `background` (agentTower.chat.runInBackground) false. */
function targetsOf(list, { on = true, background = true, now = Date.now() } = {}) {
  if (!on || !background || !list || !Array.isArray(list.tasks)) return [];
  const out = new Set();
  for (const item of list.tasks) if (runs(item, now)) out.add(keyOf(item.task.target.engine, item.task.target.sessionId));
  return [...out].sort();
}

module.exports = { targetsOf, keyOf };
