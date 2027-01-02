// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Resume All (src/schedules/scheduler.js resumeAll) resumes the tasks the last Pause All paused, and no other: not one
 * the user paused on its own row, not one the scheduler paused by itself (its conversation gone), not one an earlier
 * Pause All paused that the last one found paused already, not another machine's. Which tasks the last Pause All paused
 * is kept in their states on disk, so that a scheduler made again on the same store (a reloaded window, a new build of
 * the host) still knows them. The user's list says how many of them are still paused (`pausedAll`). On the core's own
 * clock, as 98t-schedules-core.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const MIN = 60e3;
  const START = Date.parse('2026-12-01T00:00:00Z');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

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

  const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const target = (n) => ({ kind: 'conversation', key: `claude:${sid(n)}`, engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const spec = (n, over = {}) => Object.assign({ name: `Task ${n}`, prompt: 'Look at the queue.', target: target(n), schedule: { type: 'every', minutes: 10 }, tz: 'UTC' }, over);

  /* A scheduler on store `base`, the switch on; a second one made on the same base is a host made again. */
  function make(base, clock) {
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => null, log: () => {}, emit: () => {}, dispatch: async () => ({ outcome: 'done', reason: 'ok' }) });
    sched.start();
    return { store, sched };
  }
  const statusOf = (m, id) => { const s = m.store.state(id) || {}; return `${s.status}${s.pausedReason ? `:${s.pausedReason}` : ''}`; };

  /* ── Only the last Pause All's tasks ── */
  {
    const clock = fakeClock(START);
    const base = tmp('sched-resume-all');
    const m = make(base, clock);
    await flush();
    const [a, b, own, gone, later] = [1, 2, 3, 4, 5].map((n) => m.sched.create({ task: spec(n) }).id);
    /* Another machine's active task in the same store. */
    const other = 'b1b2c3d4e5f6';
    m.store.putTask(Object.assign({}, m.store.task(a), { id: other, machine: 'other-machine', machineLabel: 'elsewhere' }));
    m.store.putState(other, { status: 'active', nextDueAt: START + 10 * MIN, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    m.sched.pause({ id: own });
    /* Paused by the scheduler itself, as when its conversation is gone. */
    m.store.putState(gone, Object.assign({}, m.store.state(gone), { status: 'paused', pausedReason: 'target-gone' }));
    m.store.putState(later, Object.assign({}, m.store.state(later), { status: 'paused', pausedReason: 'user' }));
    eq(m.sched.list({}).pausedAll, 0, 'before any Pause All, the list says no task waits for Resume All');
    eq(m.sched.resumeAll(), { resumed: 0 }, 'and Resume All resumes none');
    eq(m.sched.pauseAll(), { paused: 2 }, 'Pause All pauses the two active tasks of this machine');
    eq(m.sched.list({}).pausedAll, 2, 'the list says two tasks wait for Resume All');
    eq(m.sched.list({}, { kind: 'model', key: `claude:${sid(1)}`, title: 'x' }).pausedAll, undefined, 'a model\'s list does not say it');
    m.sched.stop();

    /* The host made again on the same store still knows them. */
    const m2 = make(base, clock);
    await flush();
    eq(m2.sched.list({}).pausedAll, 2, 'a host made again on the same store still knows which tasks the last Pause All paused');
    eq(m2.sched.resumeAll(), { resumed: 2 }, 'Resume All resumes those two');
    eq([a, b, own, gone, later, other].map((id) => statusOf(m2, id)), ['active', 'active', 'paused:user', 'paused:target-gone', 'paused:user', 'active'],
      'and leaves paused the task the user paused on its row, the one the scheduler paused, and another machine\'s as it was');
    eq([m2.sched.list({}).pausedAll, m2.sched.resumeAll()], [0, { resumed: 0 }], 'then no task waits for it, and Resume All again resumes none');
    m2.sched.stop();
  }

  /* ── A later Pause All, a task resumed and paused again on its row, the tasks deleted ── */
  {
    const clock = fakeClock(START);
    const m = make(tmp('sched-resume-all-2'), clock);
    await flush();
    const [a, b, c] = [1, 2, 3].map((n) => m.sched.create({ task: spec(n) }).id);
    eq(m.sched.pauseAll(), { paused: 3 }, 'a first Pause All pauses three');
    m.sched.resume({ id: a });
    m.sched.pause({ id: a });
    eq(m.sched.list({}).pausedAll, 2, 'one resumed and paused again on its row is no longer the last Pause All\'s');
    m.sched.resume({ id: b });
    const d = m.sched.create({ task: spec(4) }).id;
    await clock.advance(MIN);
    eq(m.sched.pauseAll(), { paused: 2 }, 'a second Pause All pauses the two that are active now');
    eq(m.sched.list({}).pausedAll, 2, 'the list counts the second Pause All\'s tasks alone');
    eq(m.sched.resumeAll(), { resumed: 2 }, 'Resume All resumes them');
    eq([a, b, c, d].map((id) => statusOf(m, id)), ['paused:user', 'active', 'paused:user', 'active'],
      'and leaves paused the one the first Pause All paused, which the second found paused already, and the one paused on its row');
    eq(m.sched.pauseAll(), { paused: 2 }, 'a third Pause All');
    m.sched.remove({ id: b });
    m.sched.remove({ id: d });
    eq([m.sched.list({}).pausedAll, m.sched.resumeAll(), statusOf(m, c)], [0, { resumed: 0 }, 'paused:user'],
      'its tasks deleted, no task waits for Resume All, and an earlier Pause All\'s task stays paused');
    m.sched.stop();
  }
};
