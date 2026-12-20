// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title a window gives a task's conversation when it makes the task (src/scheduled-tasks/form.js taskOf), as the
 * scheduler keeps it (src/schedules/scheduler.js): the task keeps it to be shown, cut to its length; a change of it
 * alone changes nothing the task does, so its revision and its approval stay; a change of the conversation is one.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const START = Date.parse('2026-12-01T00:00:00Z');
  const store = createStore({ base: tmp('sched-title'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: () => START });
  store.ready();
  writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
  const sched = createScheduler({ store, now: () => START, timers: { setTimeout: () => 0, clearTimeout: () => {} }, machine: 'test-machine', machineLabel: 'test', pid: 4242,
    alive: () => true, targetGone: async () => null, log: () => {}, emit: () => {}, onHold: () => {}, dispatch: async () => ({ outcome: 'done' }) });
  const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const target = (n, title) => ({ kind: 'conversation', key: `claude:${sid(n)}`, engine: 'claude', sessionId: sid(n), cwd: '/work/project', ...(title === undefined ? {} : { title }) });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(1, '  Budget desk '), schedule: { type: 'cron', cron: '0 9 * * *' }, tz: 'UTC' }, over);

  const { id } = sched.create({ task: spec() });
  eq([typeof id, store.task(id).target], ['string', { kind: 'conversation', key: `claude:${sid(1)}`, engine: 'claude', sessionId: sid(1), cwd: '/work/project', title: 'Budget desk' }],
    'a task made with its conversation\'s title is taken, and keeps the title to be shown');
  eq(store.task(sched.create({ task: spec({ target: target(2, 'x'.repeat(300)) }) }).id).target.title.length, 200, 'cut to 200 characters');
  eq(Object.keys(store.task(sched.create({ task: spec({ target: target(3, '') }) }).id).target).includes('title'), false, 'and an empty one is not kept');
  const before = store.task(id);
  eq(sched.update({ id, revision: before.revision, patch: { target: target(1, 'Renamed since') } }), { revision: before.revision }, 'a change of the title alone keeps the revision');
  eq([store.task(id).target.title, store.task(id).approval], ['Renamed since', before.approval], 'with the new title shown and the approval as it was');
  const moved = sched.update({ id, revision: before.revision, patch: { target: target(4, 'Another conversation') } });
  eq(moved, { revision: before.revision + 1 }, 'a change of the conversation is a new revision');
};
