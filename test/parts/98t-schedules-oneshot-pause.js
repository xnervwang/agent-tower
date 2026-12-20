// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A one-time task whose run did not go because of something the user has to look at (its conversation gone, its
 * permission mode wider, its folder changed or not trusted: scheduler.js PAUSE_AT_ONCE) is paused with that word, as a
 * repeating one is, rather than ended: resumed before its time it runs at its time; resumed after, its slot is caught
 * up as a slot missed while no host ran is, once within the catch-up time, else discarded and the task missed. One
 * whose message went and whose mode was found wider only after is paused too, and resuming it does not send it again.
 * A run that went ends the task done (done, failed, timeout, unknown); one that did not go for another reason ends it
 * missed. On the core's own clock, as 98t-schedules-core.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const Z = (s) => Date.parse(s);
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const START = Z('2026-12-01T00:00:00Z');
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
  const target = (n = 1) => ({ kind: 'conversation', key: `claude:${sid(n)}`, engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const once = (over = {}) => Object.assign({ name: 'Once', prompt: 'Look at the queue.', target: target(1), schedule: { type: 'at', at: '2026-12-01T00:30' }, tz: 'UTC' }, over);

  function make(opts = {}) {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-once'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true });
    const calls = [];
    const ctl = { answer: opts.answer || { outcome: 'done' }, gone: null };
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => ctl.gone, log: () => {}, dispatch: async (task, run) => { calls.push({ slot: run.slot, catchUp: run.catchUp, manual: run.manual }); return ctl.answer; } });
    sched.start();
    return { clock, store, sched, calls, ctl };
  }
  const outcomes = (m, id) => m.store.runs(id).map((r) => r.doc.outcome);
  const stateOf = (m, id) => m.store.state(id);
  /* A one-time task at 00:30, its run past by `ms` after the start. */
  async function ran(answer, over = {}, opts = {}) {
    const m = make({ answer, ...opts });
    await flush();
    const id = m.sched.create({ task: once(over) }).id;
    await m.clock.advance(31 * MIN);
    return { m, id };
  }

  /* ---------- what stays as it was ---------- */
  for (const outcome of ['done', 'failed', 'timeout', 'unknown']) {
    const { m, id } = await ran({ outcome, reason: outcome === 'done' ? null : `${outcome === 'failed' ? 'turn-failed' : outcome}: x` });
    eq([outcomes(m, id), stateOf(m, id).status], [[outcome], 'done'], `a one-time task whose run went and ended ${outcome} is done`);
    m.sched.stop();
  }

  /* ---------- paused, not ended ---------- */
  for (const word of ['permission-widened', 'folder-changed', 'untrusted', 'target-gone']) {
    const { m, id } = await ran({ outcome: 'skipped', reason: `${word}: what the run found` });
    eq([outcomes(m, id), stateOf(m, id).status, stateOf(m, id).pausedReason], [['skipped'], 'paused', word],
      `a one-time task whose run did not go for ${word} is paused with that word, not ended`);
    m.sched.stop();
  }
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    m.ctl.gone = true;
    await m.clock.advance(31 * MIN);
    eq([m.calls.length, outcomes(m, id), stateOf(m, id).status, stateOf(m, id).pausedReason], [0, ['skipped'], 'paused', 'target-gone'],
      'one whose conversation the session table no longer lists is paused too, before anything is sent');
    m.sched.stop();
  }

  /* ---------- resumed ---------- */
  {
    const { m, id } = await ran({ outcome: 'skipped', reason: 'folder-changed: moved' });
    m.ctl.answer = { outcome: 'done' };
    await m.clock.advance(2 * HOUR);
    const r = m.sched.resume({ id });
    eq(r.state && r.state.status, 'active', 'resumed after its time, it is active again');
    await m.clock.advance(MIN);
    eq([m.calls.length, m.calls[1] && m.calls[1].catchUp, outcomes(m, id), stateOf(m, id).status], [2, true, ['skipped', 'done'], 'done'],
      'and its slot is caught up once, as one missed while no host ran, then the task is done');
    m.sched.stop();
  }
  {
    const { m, id } = await ran({ outcome: 'skipped', reason: 'untrusted: no' });
    await m.clock.advance(8 * DAY);
    m.sched.resume({ id });
    await m.clock.advance(MIN);
    eq([m.calls.length, outcomes(m, id), String(m.store.runs(id)[1] && m.store.runs(id)[1].doc.reason).split(':')[0], stateOf(m, id).status], [1, ['skipped', 'discarded'], 'too-old', 'missed'],
      'resumed more than seven days after its time, its slot is discarded and the task missed');
    m.sched.stop();
  }
  {
    const { m, id } = await ran({ outcome: 'skipped', reason: 'permission-widened: wider' }, { catchUp: false });
    await m.clock.advance(HOUR);
    m.sched.resume({ id });
    await m.clock.advance(MIN);
    eq([m.calls.length, outcomes(m, id), stateOf(m, id).status], [1, ['skipped', 'discarded'], 'missed'], 'one that does not catch up is discarded and missed once its time has gone');
    m.sched.stop();
  }
  {
    const m = make({ answer: { outcome: 'skipped', reason: 'folder-changed: moved' } });
    await flush();
    const id = m.sched.create({ task: once({ schedule: { type: 'at', at: '2026-12-01T02:00' } }) }).id;
    await m.clock.advance(MIN);
    m.sched.runNow({ id });
    await m.clock.advance(MIN);
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason], ['paused', 'folder-changed'], 'run now before its time, a run that did not go pauses it');
    m.ctl.answer = { outcome: 'done' };
    m.sched.resume({ id });
    await m.clock.advance(30 * MIN);
    eq([m.calls.length, stateOf(m, id).status], [1, 'active'], 'resumed before its time, it waits for its time');
    await m.clock.advance(2 * HOUR);
    eq([m.calls.length, m.calls[1] && m.calls[1].catchUp, stateOf(m, id).status], [2, false, 'done'], 'and runs at it');
    m.sched.stop();
  }
  {
    const { m, id } = await ran({ outcome: 'done', reason: 'permission-widened: found wider after its turn' });
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason], ['paused', 'permission-widened'], 'one whose message went and whose mode was found wider after is paused');
    m.sched.resume({ id });
    await m.clock.advance(HOUR);
    eq([m.calls.length, stateOf(m, id).status], [1, 'done'], 'and resumed it is done, its message not sent again');
    m.sched.stop();
  }

  /* ---------- did not go for another reason ---------- */
  for (const [answer, why] of [[{ outcome: 'waiting-approval', reason: 'waiting-approval: asks' }, 'it waited for an approval'],
    [{ outcome: 'skipped', reason: 'target-busy-elsewhere: open in a terminal' }, 'its conversation was open elsewhere']]) {
    const { m, id } = await ran(answer);
    eq(stateOf(m, id).status, 'missed', `a one-time task whose run did not go because ${why} is missed, not done`);
    m.sched.stop();
  }
};
