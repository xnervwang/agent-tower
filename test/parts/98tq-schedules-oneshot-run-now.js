// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Run now on a one-time task is its one run: it does not run again at its time, and once that run ends the task ends
 * as one whose time came does (done after a run that went, whatever its outcome; missed after one that did not), its
 * days before the scheduler removes it counted from then. While that run waits or is under way, the task's time
 * starts no second one and does not mark it missed; a host that stopped with it sent leaves it done, not run again.
 * A one-time task the user paused and runs now ends the same way. Run now on a repeating task is one run more: its next
 * time stays as it was, and it runs then; its runs count toward the three in a row that pause it, the manual ones as
 * the others (a failure adds one, a run that is done starts the count again). On the core's own clock, as
 * 98t-schedules-core.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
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
  const once = (over = {}) => Object.assign({ name: 'Once', prompt: 'Look at the queue.', target: target(1), schedule: { type: 'at', at: '2026-12-01T12:00' }, tz: 'UTC' }, over);
  const hourly = (over = {}) => Object.assign({ name: 'Hourly', prompt: 'Look again.', target: target(2), schedule: { type: 'cron', cron: '0 * * * *' }, tz: 'UTC' }, over);

  function make(opts = {}) {
    const clock = opts.clock || fakeClock(START);
    const store = opts.store || createStore({ base: tmp('sched-run-now'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true });
    const calls = [];
    const ctl = { answer: opts.answer || { outcome: 'done' }, hold: null, gone: false };
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: opts.pid || 4242,
      alive: opts.alive || (() => true), targetGone: async () => ctl.gone, log: () => {},
      dispatch: async (task, run) => {
        calls.push({ id: task.id, slot: run.slot, manual: run.manual });
        if (opts.wait) return new Promise((resolve) => { ctl.hold = resolve; });
        return typeof ctl.answer === 'function' ? ctl.answer() : ctl.answer;
      } });
    sched.start();
    return { clock, store, sched, calls, ctl };
  }
  const stateOf = (m, id) => m.store.state(id) || {};

  /* ---------- a one-time task run now ---------- */
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    await m.clock.advance(10 * MIN);
    const r = m.sched.runNow({ id });
    await flush();
    const s = stateOf(m, id);
    eq([!!r.runId, m.calls.length, m.calls[0] && m.calls[0].manual], [true, 1, true], 'Run now sends it at once');
    eq([s.status, Number(s.endedAt) === m.clock.now(), s.nextDueAt], ['done', true, 0], 'that run ended, the one-time task is done, as at its time, from now on');
    await m.clock.advance(13 * HOUR);
    eq([m.calls.length, stateOf(m, id).status, m.store.runs(id).length], [1, 'done', 1], 'its own time comes and goes: it does not run again, and nothing more is recorded');
    const item = m.sched.list({}).tasks.find((x) => x.task.id === id);
    eq(item && item.removeAt, s.endedAt + 3 * DAY, 'its days before it is removed count from the end of that run');
    await m.clock.advance(s.endedAt + 3 * DAY + MIN - m.clock.now());
    eq(!!m.store.task(id), false, 'and it is removed once they are up');
    m.sched.stop();
  }
  for (const [answer, word] of [[{ outcome: 'failed', reason: 'turn-failed: it broke' }, 'failed'], [{ outcome: 'unknown' }, 'unknown']]) {
    const m = make({ answer });
    await flush();
    const id = m.sched.create({ task: once() }).id;
    m.sched.runNow({ id });
    await flush();
    await m.clock.advance(13 * HOUR);
    eq([stateOf(m, id).status, m.calls.length], ['done', 1], `run now and ${word}: done, as a run at its time that went, and not run again at its time`);
    m.sched.stop();
  }
  {
    const m = make({ wait: true });
    await flush();
    const id = m.sched.create({ task: once({ maxRunMinutes: 5 }) }).id;
    m.sched.runNow({ id });
    await flush();
    await m.clock.advance(6 * MIN);
    const s = stateOf(m, id);
    eq([s.status, (m.store.runs(id).pop() || { doc: {} }).doc.outcome], ['done', 'timeout'], 'run now and timed out: done, as a run at its time that timed out');
    await m.clock.advance(13 * HOUR);
    eq(m.calls.length, 1, 'and not run again at its time');
    m.sched.stop();
  }

  /* ---------- its time comes while that run is under way ---------- */
  {
    const m = make({ wait: true });
    await flush();
    const id = m.sched.create({ task: once({ schedule: { type: 'at', at: '2026-12-01T00:30' } }) }).id;
    await m.clock.advance(29 * MIN);
    m.sched.runNow({ id });
    await flush();
    await m.clock.advance(6 * MIN);
    const recs = m.store.runs(id).map((r) => r.doc.outcome);
    eq([m.calls.length, stateOf(m, id).status, recs], [1, 'active', ['dispatched']], 'its time comes while the run now is under way: no second run, nothing skipped, and it is not missed');
    m.ctl.hold({ outcome: 'done' });
    await flush();
    await m.clock.advance(HOUR);
    eq([stateOf(m, id).status, m.calls.length, m.store.runs(id).map((r) => r.doc.outcome)], ['done', 1, ['done']], 'once it ends the task is done, and runs no more');
    m.sched.stop();
  }

  /* ---------- the host stopped with that run sent ---------- */
  {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-run-now-host'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    /* The host that stops has a clock of its own, which stops with it: its run's time limit never comes. */
    const a = make({ clock: fakeClock(START), store, wait: true });
    await flush();
    const id = a.sched.create({ task: once() }).id;
    a.sched.runNow({ id });
    await flush();
    a.sched.stop();
    await clock.advance(5 * MIN);
    const b = make({ clock, store, pid: 5151, alive: (pid) => pid !== 4242 });
    await flush();
    await clock.advance(13 * HOUR);
    eq([store.runs(id).map((r) => r.doc.outcome), stateOf(b, id).status, b.calls.length], [['unknown'], 'done', 0],
      'a host that stopped with the run now sent: the next marks it unknown, the task done, and does not run it again at its time');
    b.sched.stop();
  }

  /* ---------- one the user paused ---------- */
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    m.sched.pause({ id });
    m.sched.runNow({ id });
    await flush();
    eq([m.calls.length, stateOf(m, id).status], [1, 'done'], 'a one-time task the user paused and runs now is done once that run ends');
    m.sched.resume({ id });
    await m.clock.advance(13 * HOUR);
    eq([m.calls.length, stateOf(m, id).status], [1, 'done'], 'resuming it after changes nothing: it does not run at its time');
    m.sched.stop();
  }

  /* ---------- a run now that could not go ---------- */
  {
    const m = make();
    await flush();
    const id = m.sched.create({ task: once() }).id;
    m.ctl.gone = true;
    m.sched.runNow({ id });
    await flush();
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason, m.calls.length], ['paused', 'target-gone', 0], 'a run now whose conversation is gone pauses the task, as a run at its time would');
    m.ctl.gone = false;
    m.sched.resume({ id });
    eq([stateOf(m, id).status, stateOf(m, id).nextDueAt, stateOf(m, id).runNowSlot], ['active', Z('2026-12-01T12:00:00Z'), undefined], 'resumed, it has its time again');
    await m.clock.advance(13 * HOUR);
    eq([m.calls.length, stateOf(m, id).status], [1, 'done'], 'and runs then, once');
    m.sched.stop();
  }

  /* ---------- a repeating task run now ---------- */
  {
    let n = 0;
    const m = make({ answer: () => (++n === 1 ? { outcome: 'failed', reason: 'turn-failed: it broke' } : { outcome: 'done' }) });
    await flush();
    const id = m.sched.create({ task: hourly() }).id;
    await m.clock.advance(10 * MIN);
    const before = stateOf(m, id);
    m.sched.runNow({ id });
    await flush();
    const after = stateOf(m, id);
    eq([after.status, after.nextDueAt, after.offsetMs, after.pausedReason], [before.status, before.nextDueAt, before.offsetMs, before.pausedReason],
      'run now on a repeating task leaves its next time, and its state, as they were');
    eq([after.nextDueAt, after.failures], [Z('2026-12-01T01:00:00Z'), { class: 'turn-failed', count: 1 }],
      'its next time is the hour still; a failed run now counts toward the three in a row that pause it, as any run');
    await m.clock.advance(55 * MIN);
    eq([m.calls.map((c) => [c.manual, c.slot === Z('2026-12-01T01:00:00Z')]), stateOf(m, id).status, stateOf(m, id).failures],
      [[[true, false], [false, true]], 'active', { class: null, count: 0 }], 'it runs at the hour as it would have, and that run being done starts the count again');
    m.sched.stop();
  }
};
