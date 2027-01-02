// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduler's switches (src/schedules/scheduler.js takeSwitches) as a request finds them, not as the last pass left
 * them: a host whose first pass came while no window had reached it, blocked() then saying uninstalled, answers the
 * list of the window that reaches it with the switches enabled.json has, at once, with no pass in between; so does a
 * list after a window wrote enabled.json anew, and Run now. The answer that finds a switch changed tells the windows,
 * as a pass that finds one does. The scheduler's timers never fire here, so that no pass of the timer's comes in
 * between.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const START = Date.parse('2027-01-02T10:00:00Z');
  const UNINSTALLED = 'uninstalled: no editor keeps a copy of Agent Tower, and no window has reached this host';

  /* A clock that moves only when told, which the timers of the scheduler are set on and never fire here. */
  const timers = new Map();
  let seq = 0;
  const clock = { now: () => START, timers: { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, ms }); return id; }, clearTimeout: (id) => { timers.delete(id); } } };

  const store = createStore({ base: tmp('sched-switch-now'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
  store.ready();
  const enabled = (over = {}) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, newConversations: true, commands: true, ...over });
  enabled();
  let blocked = UNINSTALLED;
  const emitted = [], calls = [];
  const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
    targetGone: async () => null, log: () => {}, emit: (id) => emitted.push(id), blocked: () => blocked,
    dispatch: async (task) => { calls.push(task.id); return { outcome: 'done', reason: null }; } });
  const spec = { name: 'Fresh start', prompt: 'Look at the queue.', target: { kind: 'new', engine: 'codex', cwd: '/work/project', settings: { model: '', effort: '', permissionMode: '' } },
    schedule: { type: 'every', minutes: 10 }, tz: 'UTC' };
  sched.start();
  await flush();
  const made = sched.create({ task: spec }, { kind: 'user' });
  eq(typeof made.id, 'string', 'a task that starts a new conversation each time is kept');
  await flush();

  /* No window has reached the host yet: nothing runs. */
  const first = sched.list({});
  eq([first.on, first.newConversations, first.commands, first.blocked], [false, false, false, UNINSTALLED], 'while blocked() says uninstalled, the list says nothing runs, and why');

  /* A window reaches the host and asks for the list before any pass of the timer's. */
  blocked = '';
  emitted.length = 0;
  const after = sched.list({});
  eq([after.on, after.newConversations, after.commands, 'blocked' in after], [true, true, true, false],
    'the list that the window reaching the host asks for says what enabled.json says, at once');
  const item = after.tasks.find((x) => x.task.id === made.id);
  const row = V.model({ ...after, tasks: [item] }, { now: START, folders: ['/work'], machine: 'test-machine', trusted: true, background: true, host: { state: 'ok' } }).groups[0].rows[0];
  eq([!!item && item.next.length, row.readOnly, row.can.edit, row.can.run], [3, '', true, true],
    'and its task that starts a new conversation is listed with its next times, runnable and editable in the view, not read-only for a switch that is on');
  eq(emitted.includes(''), true, 'the windows are told that every task changed, as a pass that finds a switch changed tells them');
  await flush();

  /* A window writes enabled.json anew, and asks at once. */
  enabled({ commands: false });
  eq(sched.list({}).commands, false, 'tasks that run a command turned off in enabled.json: the next list says so');
  enabled({ commands: true, newConversations: false });
  const nw = sched.list({});
  eq([nw.commands, nw.newConversations], [true, false], 'turned on again, and those that start a new conversation off: the next list says both');
  eq(String((sched.runNow({ id: made.id }) || {}).refused || '').split(':')[0], 'new-off', 'and Run now of that task is refused for the switch as it is now');
  enabled();
  const ran = sched.runNow({ id: made.id });
  eq(ran && ran.refused, undefined, 'turned on again, Run now of it is not refused for the switch the last pass saw');
  await flush();
  eq(calls.includes(made.id), true, 'and it runs');

  /* The host is blocked again, as when the last editor's copy goes before a window reached a new host. */
  blocked = UNINSTALLED;
  const refused = String((sched.runNow({ id: made.id }) || {}).refused || '');
  eq([!!refused, sched.list({}).blocked], [true, UNINSTALLED], 'then Run now is refused, and the list says why nothing runs, with no pass in between');
  sched.stop();
};
