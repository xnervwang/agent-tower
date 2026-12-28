// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A scheduled task that starts a new conversation each time (target kind 'new'), while the windows' switch for those
 * is off: the scheduler (src/schedules/scheduler.js) lists it and never runs it, as the builds before such tasks ran
 * did; it holds no host and wants no system entry; Run now is refused; the window's reading of whether a task wants
 * the entry (src/scheduled-tasks/window.js entryNeeded) leaves it out; the view (src/scheduled-tasks/view.js) shows
 * it read-only, deletable, not runnable. One case for each rule.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const { entryNeeded } = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
  const V = require(path.join(root, 'src', 'scheduled-tasks', 'view.js'));
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const START = Date.parse('2026-12-01T00:00:00Z');
  const MIN = 60e3;

  function fakeClock(start) {
    let t = start, seq = 0;
    const timers = new Map();
    return {
      now: () => t,
      timers: {
        setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; },
        clearTimeout: (id) => { timers.delete(id); },
      },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at || (x.at === next[1].at && id < next[0]))) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at);
          timers.delete(next[0]);
          next[1].fn();
          await flush();
        }
        t = end;
        await flush();
      },
    };
  }

  const newTarget = { kind: 'new', engine: 'codex', cwd: '/work/project', settings: { model: 'm', effort: 'high', permissionMode: 'ask' } };
  const spec = { name: 'Fresh start', prompt: 'Look at the queue.', target: newTarget, schedule: { type: 'every', minutes: 10 }, tz: 'UTC' };

  /* The windows' switch for scheduled tasks on; the one for new conversations not given, as a build before it writes. */
  const clock = fakeClock(START);
  const store = createStore({ base: tmp('sched-new-off'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
  store.ready();
  writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
  const calls = [], held = [], wanted = [];
  const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
    targetGone: async () => null, log: () => {}, onHold: (h) => held.push(h), onWant: (w) => wanted.push(w),
    dispatch: async (task) => { calls.push(task.id); return { outcome: 'done', reason: null }; } });
  sched.start();
  await flush();
  const made = sched.create({ task: spec }, { kind: 'user' });
  eq(typeof made.id, 'string', 'a task that starts a new conversation is kept');
  await clock.advance(25 * MIN);
  const item = sched.list({}).tasks.find((x) => x.task.id === made.id);
  eq([calls, !!item, item && item.task.target.kind], [[], true, 'new'], 'with the switch for new conversations off it is listed and never run');
  eq([sched.holdsHost(), sched.wantsEntry(), held.includes(true), wanted.includes(true)], [false, false, false, false], 'it holds no host and wants no entry');
  eq(String((sched.runNow({ id: made.id }) || {}).refused || '').split(':')[0], 'new-off', 'Run now is refused, saying those tasks are off');
  eq(entryNeeded({ on: true, tasks: [item] }), false, 'the window does not count it as a task that wants the entry');
  const m = V.model({ tasks: [item], machine: 'test-machine' }, { now: START, folders: ['/work'], machine: 'test-machine', trusted: true, background: true, host: { state: 'ok' } });
  const r = m.groups[0].rows[0];
  eq([/starts a new conversation/.test(r.readOnly), r.can.run, r.can.edit, r.can.remove], [true, false, false, true], 'the view shows it read-only: deletable, not run nor edited');
  sched.stop();
};
