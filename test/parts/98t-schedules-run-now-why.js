// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Why Run now is refused (src/schedules/scheduler.js runNow, startWhy), for a task that sends to an existing
 * conversation, one that starts a new conversation each time and one that runs a command: while nothing runs, whether
 * blocked() names the reason (the host's log line says it as "nothing runs: <reason>") or the windows turned the tasks
 * or background running off, every kind is refused with that reason (off: ...), not with the switch of its own kind,
 * which is then off only because everything is; with only the switch of one kind off, that kind is refused for its
 * switch (new-off, commands-off) and the others run. The scheduler's timers never fire here.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const START = Date.parse('2027-01-02T10:00:00Z');
  const UNINSTALLED = 'uninstalled: no editor keeps a copy of Agent Tower, and no window has reached this host';
  const SWITCHED = 'off: scheduled tasks are turned off, or agentTower.chat.runInBackground is';

  const timers = new Map();
  let seq = 0;
  const clock = { now: () => START, timers: { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, ms }); return id; }, clearTimeout: (id) => { timers.delete(id); } } };
  const store = createStore({ base: tmp('sched-run-now-why'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
  store.ready();
  const enabled = (over = {}) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, newConversations: true, commands: true, ...over });
  enabled();
  let blocked = '';
  const sent = [], commanded = [];
  /* A command's run waits until the end of the check, so that the next Run now of it finds none under way only once it
     has been let go. */
  const commands = {
    run: (task) => new Promise((resolve) => { commanded.push({ id: task.id, end: resolve }); }),
    adopt: () => new Promise(() => {}), stop: () => '', sweep: () => {},
  };
  const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true, platform: 'linux',
    targetGone: async () => false, log: () => {}, emit: () => {}, blocked: () => blocked, commands,
    dispatch: async (task) => { sent.push(task.id); return { outcome: 'done', reason: null }; } });
  sched.start();
  await flush();
  const every = { type: 'every', minutes: 10 };
  const kept = (task) => { const r = sched.create({ task }, { kind: 'user' }); eq(typeof r.id, 'string', `the task "${task.name}" is kept`, r); return r.id; };
  const ids = {
    existing: kept({ name: 'Queue check', prompt: 'Look at the queue.', schedule: every, tz: 'UTC',
      target: { kind: 'conversation', key: 'claude:00000000-0000-4000-8000-000000000071', engine: 'claude', sessionId: '00000000-0000-4000-8000-000000000071', cwd: '/work/project' } }),
    fresh: kept({ name: 'Fresh start', prompt: 'Look at the queue.', schedule: every, tz: 'UTC',
      target: { kind: 'new', engine: 'codex', cwd: '/work/project', settings: { model: '', effort: '', permissionMode: '' } } }),
    command: kept({ kind: 'command', name: 'Disk check', command: { line: './check.sh --since 1d', cwd: '/work/project', timeoutMinutes: 30 }, schedule: every, tz: 'UTC' }),
  };
  const why = () => Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, String((sched.runNow({ id }) || {}).refused || '')]));
  /* Lets every run Run now started end, so that none is under way for the next Run now. */
  const letGo = async () => { await flush(); for (const c of commanded.splice(0)) c.end({ outcome: 'done', reason: null, summary: '', command: { exitCode: 0, tail: '', news: false } }); await flush(); };

  /* Nothing runs, as blocked() says why: the host judged Agent Tower uninstalled. */
  blocked = UNINSTALLED;
  eq(why(), { existing: `off: ${UNINSTALLED}`, fresh: `off: ${UNINSTALLED}`, command: `off: ${UNINSTALLED}` },
    'while the host runs nothing, as it takes Agent Tower for uninstalled, Run now of every kind of task is refused with that reason, in the words of its log line, not for the switch of its kind');
  eq([sent.length, commanded.length], [0, 0], 'and nothing runs');

  /* Nothing runs, as the windows turned the tasks off, or background running. */
  blocked = '';
  enabled({ enabled: false });
  eq(why(), { existing: SWITCHED, fresh: SWITCHED, command: SWITCHED }, 'with the scheduled tasks turned off in enabled.json, every kind is refused as off, for that');
  enabled({ runInBackground: false });
  eq(why(), { existing: SWITCHED, fresh: SWITCHED, command: SWITCHED }, 'and so with background running off');

  /* Only the switch of one kind off: that kind is refused for it, the others run. */
  enabled({ newConversations: false });
  const newOff = why();
  eq([newOff.fresh.split(':')[0], newOff.existing, newOff.command], ['new-off', '', ''],
    'with only the tasks that start a new conversation off, Run now of such a task is refused for that switch, and the other two run');
  await letGo();
  enabled({ commands: false });
  const cmdOff = why();
  eq([cmdOff.command.split(':')[0], cmdOff.existing, cmdOff.fresh], ['commands-off', '', ''],
    'with only the tasks that run a command off, Run now of such a task is refused for that switch, and the other two run');
  await letGo();
  eq([sent.filter((id) => id === ids.existing).length, sent.filter((id) => id === ids.fresh).length], [2, 1], 'each Run now that was not refused sent its prompt');
  sched.stop();
};
