// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core of the scheduled tasks (src/schedules/scheduler.js) on a clock the checks move: a due run claimed, recorded
 * as dispatched before it is handed over and recorded again when it ends; a slot run once; the global limit of runs,
 * one run at a time per target conversation, the queue's time limit and busy slots; a run's time limit; three failures
 * of a kind in a row; catching up only the latest slot missed while no host ran, within seven days; one-time tasks'
 * ends and expiry; a target that is gone; the windows' switch; what a host that stopped left; approvals bound to a
 * revision; tasks this host shows without running them; pausing, seeing records, and whether the host is held.
 */
const path = require('path');

module.exports = async ({ eq, tmp }) => {
  const S = (f) => require(path.join(__dirname, '..', '..', 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler, summaryOf } = S('scheduler.js');
  const time = S('time.js');
  const Z = (s) => Date.parse(s);
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const START = Z('2026-12-01T00:00:00Z');
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

  /* A clock the checks move, with the timers set on it. */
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
      set(ms) { t = ms; },
    };
  }

  const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const target = (n = 1) => ({ kind: 'conversation', key: `claude:${sid(n)}`, engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const every = (m) => ({ type: 'every', minutes: m });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(1), schedule: every(10), tz: 'UTC' }, over);

  /* A scheduler on a store of its own, the switch on. opts: dispatch, alive, gone, limits, machine, clock, base. */
  function make(opts = {}) {
    const clock = opts.clock || fakeClock(START);
    const base = opts.base || tmp('sched-core');
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    const on = (enabled, runInBackground = true) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled, runInBackground });
    if (opts.on !== false) on(true);
    const calls = [];
    const emitted = [];
    const held = [];
    const ctl = { dispatch: opts.dispatch || (async () => ({ outcome: 'done', reason: 'ok' })), alive: opts.alive || (() => true), gone: opts.gone === undefined ? null : opts.gone };
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: opts.machine || 'test-machine', machineLabel: 'test', pid: opts.pid || 4242,
      alive: (...a) => ctl.alive(...a), targetGone: async () => ctl.gone, limits: opts.limits, log: () => {}, emit: (id) => emitted.push(id), onHold: (h) => held.push(h),
      dispatch: opts.stub ? undefined : (task, run, context) => { calls.push({ id: task.id, slot: run.slot, runId: run.runId, catchUp: run.catchUp, manual: run.manual, prompt: run.prompt }); return ctl.dispatch(task, run, context); } });
    return { clock, base, store, sched, calls, emitted, held, ctl, on };
  }
  const started = async (m) => { m.sched.start(); await flush(); return m; };
  /* A dispatch that ends when the check says. */
  const gate = () => { const ends = []; const fn = () => new Promise((resolve) => ends.push(resolve)); return { fn, ends }; };
  const runsOf = (m, id) => m.store.runs(id).map((r) => r.doc);
  const outcomes = (m, id) => runsOf(m, id).map((r) => r.outcome);
  const stateOf = (m, id) => m.store.state(id);

  /* ── A due run ── */
  {
    const m = await started(make());
    let seenBefore = null;
    m.ctl.dispatch = async (task, run) => { seenBefore = m.store.runsOfSlot(task.id, run.slot).map((r) => [r.doc.outcome, r.doc.dispatchedAt > 0]); return { outcome: 'done', reason: 'ok', summary: 'All clear.', conversationKey: 'claude:x' }; };
    const { id } = m.sched.create({ task: spec() });
    const st = stateOf(m, id);
    eq([/^[0-9a-f]{12}$/.test(id), st.status, st.nextDueAt, st.offsetMs], [true, 'active', START + 10 * MIN, time.offsetOf(id)], 'a new task of the user\'s is active, its next slot and offset set');
    eq(m.store.task(id).approval, { state: 'approved', revision: 1, at: START }, 'and approved at its first revision');
    await m.clock.advance(10 * MIN - 1000);
    eq(m.calls.length, 0, 'nothing runs before its time');
    await m.clock.advance(1000 + st.offsetMs);
    eq([m.calls.length, m.calls[0] && m.calls[0].runId, m.calls[0] && m.calls[0].prompt], [1, `${id}-${START + 10 * MIN}`, 'Look at the queue.'], 'at its slot plus its offset it is handed over once, known by its task and slot');
    eq(seenBefore, [['dispatched', true]], 'its record says dispatched before it is handed over');
    const r = runsOf(m, id)[0];
    eq([r.outcome, r.reason, r.summary, r.conversationKey, r.seen, r.endedAt >= r.dispatchedAt, r.claimedAt > 0], ['done', 'ok', 'All clear.', 'claude:x', false, true, true], 'and what it ended in afterwards');
    eq([m.store.claimOf(id), stateOf(m, id).lastRun.outcome, stateOf(m, id).nextDueAt], [undefined, 'done', START + 20 * MIN], 'the claim is let go, and the state has the run and the next slot');
    eq(m.emitted.includes(id), true, 'the windows are told the task changed');
    /* The clocks go back an hour: the slot that ran is not run again. */
    m.clock.set(m.clock.now() - HOUR);
    await m.clock.advance(HOUR);
    eq(m.calls.length, 1, 'when the clocks go back, a slot that ran is not run again');
    m.store.putState(id, Object.assign({}, stateOf(m, id), { nextDueAt: START + 10 * MIN }));
    await m.clock.advance(31e3);
    eq([m.calls.length, stateOf(m, id).nextDueAt > START + 10 * MIN], [1, true], 'nor when the state names it again');
    m.sched.stop();
  }

  /* ── The default dispatch ── */
  {
    const m = await started(make({ stub: true }));
    const order = [];
    const put = m.store.putRun;
    m.store.putRun = (id, slot, n, doc) => { order.push(doc.outcome); return put(id, slot, n, doc); };
    const { id } = m.sched.create({ task: spec() });
    await m.clock.advance(11 * MIN);
    eq([order, runsOf(m, id)[0].reason], [['dispatched', 'done'], 'dispatch-stub'], 'the default dispatch records the run dispatched, then done (dispatch-stub)');
    m.sched.stop();
  }

  /* ── The global limit ── */
  {
    const g = gate();
    const m = await started(make({ dispatch: g.fn }));
    const ids = [1, 2, 3, 4, 5].map((n) => m.sched.create({ task: spec({ target: target(n) }) }).id);
    await m.clock.advance(11 * MIN);
    eq([m.sched.running().length, m.sched.queued().length], [3, 2], 'at most three runs are under way; the others wait');
    g.ends[0]({ outcome: 'done' });
    await flush();
    eq([m.sched.running().length, m.sched.queued().length, m.calls.length], [3, 1, 4], 'one ending lets the next start');
    for (const e of g.ends.slice(1)) e({ outcome: 'done' });
    await flush();
    for (const e of g.ends.slice(4)) e({ outcome: 'done' });
    await flush();
    eq(ids.map((x) => outcomes(m, x)[0]), ['done', 'done', 'done', 'done', 'done'], 'and each runs in turn');
    m.sched.stop();
  }

  /* ── One run at a time per conversation, the earliest slot first; busy slots; the queue's time limit ── */
  {
    const g = gate();
    const m = await started(make({ dispatch: g.fn }));
    const blocker = m.sched.create({ task: spec({ name: 'C', schedule: every(5) }) }).id;
    const a = m.sched.create({ task: spec({ name: 'A', schedule: every(20) }) }).id;
    const b = m.sched.create({ task: spec({ name: 'B', schedule: every(15) }) }).id;
    await m.clock.advance(21 * MIN);
    eq([m.calls.map((c) => c.id), m.sched.queued().map((q) => q.id)], [[blocker], [b, a]], 'tasks of one conversation wait for its run, the earlier slot first');
    eq(outcomes(m, blocker), ['dispatched', 'skipped', 'skipped', 'skipped'], 'a slot that comes while the task\'s run is under way is skipped');
    eq(runsOf(m, blocker)[1].reason.split(':')[0], 'busy-slot', 'as busy-slot');
    g.ends[0]({ outcome: 'done' });
    await flush();
    eq(m.calls.map((c) => c.id), [blocker, b], 'its end lets the earliest waiting one start');
    /* B never ends; A waits more than half an hour. A was queued at its slot plus its offset (up to 44 s) and the
       scan comes every 30 s, so the timeout is seen up to 74 s after the half hour: one more minute takes the clock
       past that every time, and short of A's next slot. */
    await m.clock.advance(31 * MIN);
    eq([outcomes(m, a).slice(0, 1), runsOf(m, a)[0].reason.split(':')[0], m.calls.length], [['skipped'], 'queue-timeout', 2], 'a run that waits more than 30 minutes is skipped');
    m.sched.stop();
  }

  /* ── A run's time limit, and three failures of a kind ── */
  {
    const m = await started(make({ dispatch: () => new Promise(() => {}) }));
    const { id } = m.sched.create({ task: spec({ maxRunMinutes: 5, schedule: every(60) }) });
    await m.clock.advance(HOUR + 45e3);
    eq(m.sched.running(), [id], 'a run is under way');
    const beat0 = m.store.claimOf(id).heartbeatAt;
    await m.clock.advance(65e3);
    eq(m.store.claimOf(id).heartbeatAt > beat0, true, 'its holder rewrites the claim\'s heartbeat while it runs');
    await m.clock.advance(5 * MIN);
    eq([outcomes(m, id), m.store.claimOf(id), stateOf(m, id).failures], [['timeout'], undefined, { class: 'timeout', count: 1 }], 'past its maxRunMinutes it ends as timeout and lets go of the claim');
    m.sched.stop();
  }
  {
    const m = await started(make());
    const said = [];
    m.ctl.dispatch = async () => said.shift() || { outcome: 'done' };
    const { id } = m.sched.create({ task: spec() });
    said.push({ outcome: 'failed', reason: 'credentials: the token expired' }, { outcome: 'failed', reason: 'program-missing: claude not found' }, { outcome: 'failed', reason: 'credentials: again' },
      { outcome: 'done' }, { outcome: 'failed', reason: 'credentials: 1' }, { outcome: 'failed', reason: 'credentials: 2' });
    await m.clock.advance(61 * MIN);
    eq([stateOf(m, id).status, stateOf(m, id).failures], ['active', { class: 'credentials', count: 2 }], 'failures of different kinds, or broken by a done run, do not add up');
    said.push({ outcome: 'failed', reason: 'credentials: 3' });
    await m.clock.advance(10 * MIN);
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason], ['paused', 'failures: credentials'], 'three failures of a kind in a row pause the task');
    const n = m.calls.length;
    await m.clock.advance(30 * MIN);
    eq(m.calls.length, n, 'and a paused task does not run');
    m.sched.resume({ id });
    eq([stateOf(m, id).status, stateOf(m, id).failures.count], ['active', 0], 'resuming it starts the count again');
    m.sched.stop();
  }
  {
    const m = await started(make({ dispatch: async () => ({ outcome: 'failed', reason: 'permission-widened: it now runs tools without asking' }) }));
    const { id } = m.sched.create({ task: spec() });
    await m.clock.advance(11 * MIN);
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason], ['paused', 'permission-widened'], 'a run that found the permissions wider pauses its task at once');
    m.sched.stop();
  }
  {
    const m = await started(make({ dispatch: async () => ({ outcome: 'waiting-approval', reason: 'waiting-approval: it waits for the user' }) }));
    const { id } = m.sched.create({ task: spec() });
    await m.clock.advance(31 * MIN);
    eq([outcomes(m, id), stateOf(m, id).pausedReason], [['waiting-approval', 'waiting-approval', 'waiting-approval'], 'failures: waiting-approval'], 'three runs in a row that found it waiting for approval pause it');
    m.sched.stop();
  }

  /* ── Catching up what went by while no host ran ── */
  const gap = async (over, away, { on = true } = {}) => {
    const clock = fakeClock(START);
    const m1 = await started(make({ clock }));
    const { id } = m1.sched.create({ task: spec(over) });
    m1.sched.stop();
    clock.set(START + away);
    const m2 = make({ clock, base: m1.base, on });
    m2.ctl.dispatch = m1.ctl.dispatch;
    await started(m2);
    return { m: m2, id };
  };
  {
    const { m, id } = await gap({ schedule: every(60) }, 70 * MIN);
    eq([m.calls.length, m.calls[0] && m.calls[0].catchUp, runsOf(m, id).length, runsOf(m, id)[0].missed], [1, true, 1, undefined], 'a slot missed while no host ran is caught up once the host runs');
    m.sched.stop();
  }
  {
    const { m, id } = await gap({ schedule: every(60) }, 100 * HOUR + 30 * MIN);
    eq([m.calls.length, m.calls[0].slot, runsOf(m, id).length, runsOf(m, id)[0].missed], [1, START + 100 * HOUR, 1, 99], 'of 100 missed, only the latest is caught up, one record counting the 99 before it');
    m.sched.stop();
  }
  for (const [away, run, label] of [[6 * DAY + 23 * HOUR, true, '6 days 23 hours'], [7 * DAY, true, '7 days'], [8 * DAY, false, '8 days']]) {
    const { m, id } = await gap({ schedule: { type: 'at', at: '2026-12-01T01:00' } }, HOUR + away);
    eq([m.calls.length, outcomes(m, id), stateOf(m, id).status], run ? [1, ['done'], 'done'] : [0, ['discarded'], 'missed'],
      `a one-time task missed by ${label} is ${run ? 'caught up' : 'discarded, and missed'}`);
    if (!run) eq(runsOf(m, id)[0].reason.split(':')[0], 'too-old', 'with the reason too-old');
    m.sched.stop();
  }
  {
    const { m, id } = await gap({ schedule: every(60), catchUp: false }, 5 * HOUR + 30 * MIN);
    eq([m.calls.length, outcomes(m, id), runsOf(m, id)[0].reason.split(':')[0], runsOf(m, id)[0].missed], [0, ['discarded'], 'catch-up-off', 4], 'a task that does not catch up records the latest as discarded and runs none');
    await m.clock.advance(31 * MIN);
    eq(m.calls.length, 1, 'and runs at its next slot');
    m.sched.stop();
  }

  /* ── One-time tasks and expiry ── */
  {
    const m = await started(make());
    const once = m.sched.create({ task: spec({ schedule: { type: 'at', at: '2026-12-01T00:30' } }) }).id;
    const early = m.sched.create({ task: spec({ target: target(2), schedule: { type: 'at', at: '2026-12-01T02:00' }, expiresAt: START + HOUR }) }).id;
    const ends = m.sched.create({ task: spec({ target: target(3), schedule: every(10), expiresAt: START + 25 * MIN }) }).id;
    eq(m.sched.create({ task: spec({ schedule: { type: 'at', at: '2026-11-30T00:00' } }) }).refused, 'that time has passed', 'a one-time task for a time gone by is refused');
    await m.clock.advance(31 * MIN);
    eq([outcomes(m, once), stateOf(m, once).status], [['done'], 'done'], 'a one-time task is done once it ran');
    eq([outcomes(m, ends), stateOf(m, ends).status], [['done', 'done'], 'expired'], 'a task runs until its expiry, then is expired');
    await m.clock.advance(HOUR);
    eq([outcomes(m, early), stateOf(m, early).status], [[], 'expired'], 'one whose expiry comes before its time is expired without running');
    await m.clock.advance(2 * HOUR);
    eq(m.calls.length, 3, 'and tasks that ran their course run no more');
    m.sched.stop();
  }

  /* A one-time task waiting behind another run of its conversation; and one whose host stopped while it waited. */
  {
    const clockA = fakeClock(START);
    const g = gate();
    const m1 = await started(make({ clock: clockA, dispatch: g.fn, pid: 1111 }));
    const blocker = m1.sched.create({ task: spec({ name: 'C', schedule: every(5), maxRunMinutes: 600 }) }).id;
    const once = m1.sched.create({ task: spec({ name: 'O', schedule: { type: 'at', at: '2026-12-01T00:30' } }) }).id;
    await clockA.advance(31 * MIN);
    await clockA.advance(2 * MIN);
    eq([m1.sched.queued().map((q) => q.id), stateOf(m1, once).status], [[once], 'active'], 'a one-time task that waits for its conversation stays active while it waits');
    /* That host stops without a word (its clock is never moved again); the next one starts ten minutes later. */
    const clockB = fakeClock(START + 43 * MIN);
    const m2 = await started(make({ clock: clockB, base: m1.base, alive: () => false, pid: 2222 }));
    eq([outcomes(m2, blocker)[0], m2.calls.map((c) => [c.id, c.catchUp]), outcomes(m2, once), stateOf(m2, once).status], ['unknown', [[once, true], [blocker, true]], ['done'], 'done'],
      'when its host stopped while it waited, the next host catches it up as a slot no host ran, before the other task\'s later slot');
    m2.sched.stop();
  }
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() });
    m.sched.pause({ id });
    m.sched.update({ id, revision: 1, patch: { prompt: 'Another thing.' } }, { kind: 'model', key: `claude:${sid(1)}` });
    eq([stateOf(m, id).status, m.store.task(id).approval.state], ['paused', 'pending'], 'a model\'s change to a task the user paused leaves it paused, its approval waiting');
    eq(m.sched.resume({ id }).state.status, 'pending', 'and resumed, it waits for approval');
    m.sched.stop();
  }

  /* ── A target that is gone ── */
  {
    const m = await started(make({ gone: true }));
    const { id } = m.sched.create({ task: spec() });
    await m.clock.advance(11 * MIN);
    eq([m.calls.length, outcomes(m, id), stateOf(m, id).status, stateOf(m, id).pausedReason], [0, ['skipped'], 'paused', 'target-gone'], 'a task whose conversation is gone is paused, its slot skipped');
    m.ctl.gone = null;
    m.sched.resume({ id });
    await m.clock.advance(10 * MIN);
    eq(m.calls.length, 1, 'when that cannot be told, the run goes on');
    m.sched.stop();
  }

  /* ── The windows' switch ── */
  {
    const m = await started(make({ on: false }));
    const { id } = m.sched.create({ task: spec() });
    const once = m.sched.create({ task: spec({ target: target(2), schedule: { type: 'at', at: '2026-12-01T00:15' } }) }).id;
    eq(m.sched.holdsHost(), false, 'with the switch off the host is not held');
    await m.clock.advance(25 * MIN);
    eq([m.calls.length, outcomes(m, id), stateOf(m, id).nextDueAt], [0, [], START + 30 * MIN], 'with the switch off slots go by unrun and unrecorded');
    eq([outcomes(m, once), stateOf(m, once).status], [['discarded'], 'missed'], 'and a one-time task\'s slot is discarded, the task missed');
    eq(m.sched.runNow({ id }).refused.split(':')[0], 'off', 'nothing is run now either');
    m.on(true);
    await m.clock.advance(30e3);
    eq(m.calls.length, 0, 'turned on, they are not caught up');
    await m.clock.advance(5 * MIN + 45e3);
    eq(m.calls.length, 1, 'and the next slot runs');
    m.on(true, false);
    await m.clock.advance(10 * MIN);
    eq(m.calls.length, 1, 'with agentTower.chat.runInBackground off they do not run');
    m.sched.stop();
  }

  /* ── What a host that stopped left ── */
  {
    const clock = fakeClock(START);
    const m1 = await started(make({ clock, dispatch: () => new Promise(() => {}), pid: 1111 }));
    const { id } = m1.sched.create({ task: spec() });
    await clock.advance(11 * MIN);
    eq([outcomes(m1, id), m1.store.claimOf(id).pid], [['dispatched'], 1111], 'a run is under way when its host stops');
    m1.sched.stop();
    const m2 = await started(make({ clock, base: m1.base, alive: () => false, pid: 2222 }));
    const r = runsOf(m2, id)[0];
    eq([r.outcome, r.reason.split(':')[0], m2.store.claimOf(id), stateOf(m2, id).lastRun.outcome], ['unknown', 'host-gone', undefined, 'unknown'],
      'the next host takes the claim over and marks the run unknown');
    await clock.advance(5 * MIN);
    eq(m2.calls.length, 0, 'and does not send it again');
    m2.sched.stop();
  }
  {
    const m = make();
    const { id } = (await started(make({ base: m.base, clock: m.clock }))).sched.create({ task: spec() });
    m.store.putRun(id, START + 10 * MIN, 1, { runId: `${id}-${START + 10 * MIN}`, slot: START + 10 * MIN, outcome: 'dispatched', dispatchedAt: START });
    await started(m);
    eq(outcomes(m, id), ['unknown'], 'a record left dispatched with no claim is marked unknown');
    m.sched.stop();
  }
  {
    const m = make({ alive: () => false });
    const m0 = await started(make({ base: m.base, clock: m.clock }));
    const { id } = m0.sched.create({ task: spec() });
    m0.sched.stop();
    const slot = START + 10 * MIN;
    m.store.claim(id, { pid: 999999, procStart: '1', machine: 'test-machine', runId: `${id}-${slot}`, at: START, heartbeatAt: START });
    await started(m);
    eq([outcomes(m, id), runsOf(m, id)[0] && runsOf(m, id)[0].reason.split(':')[0], m.store.claimOf(id)], [['skipped'], 'host-stopped', undefined],
      'a claim left before the run was sent is taken over and the run recorded as not sent');
    m.sched.stop();
  }
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() });
    m.store.claim(id, { pid: 77, machine: 'other-machine', runId: `${id}-1`, at: m.clock.now(), heartbeatAt: m.clock.now() + 9 * MIN });
    await m.clock.advance(11 * MIN);
    eq([m.calls.length, outcomes(m, id), runsOf(m, id)[0].reason.split(':')[0]], [0, ['skipped'], 'busy-slot'], 'a claim another machine keeps fresh is left to it');
    m.store.release(id);
    m.store.claim(id, { pid: 77, machine: 'other-machine', runId: `${id}-1`, at: m.clock.now(), heartbeatAt: m.clock.now() - 3 * MIN });
    await m.clock.advance(10 * MIN);
    eq([m.calls.length, m.store.runsOfSlot(id, 1).map((r) => r.doc.reason.split(':')[0])], [1, ['host-stopped']], 'one whose heartbeat is older than two minutes is taken over');
    m.sched.stop();
  }

  /* ── Approval ── */
  {
    const m = await started(make());
    const model = { kind: 'model', key: `claude:${sid(1)}` };
    const { id } = m.sched.create({ task: spec() }, model);
    const t0 = m.store.task(id);
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason, t0.approval.state, t0.createdBy, t0.expiresAt], ['pending', 'approval-needed', 'pending', model, null],
      'a model\'s task waits for approval, and has no end unless it names one');
    eq(m.sched.holdsHost(), false, 'it does not hold the host');
    await m.clock.advance(25 * MIN);
    eq([m.calls.length, m.sched.runNow({ id }).refused.split(':')[0]], [0, 'approval-needed'], 'it does not run, not even when asked to now');
    eq(m.sched.approve({ id, revision: 2 }), { conflict: 1 }, 'an approval of another revision is refused');
    eq(m.sched.approve({ id, revision: 1 }).state.status, 'active', 'approving its revision makes it active');
    await m.clock.advance(10 * MIN);
    eq(m.calls.length, 1, 'and it runs');
    eq(m.sched.update({ id, revision: 1, patch: { prompt: 'Something else.' } }, model), { revision: 2 }, 'a model\'s change makes a new revision');
    eq([stateOf(m, id).status, m.store.task(id).approval], ['pending', { state: 'pending', revision: 2, at: 0 }], 'which waits for approval again');
    await m.clock.advance(20 * MIN);
    eq(m.calls.length, 1, 'and nothing runs meanwhile, of either revision');
    eq(m.sched.reject({ id, revision: 2 }).state.status, 'cancelled', 'rejecting it cancels the task');
    await m.clock.advance(20 * MIN);
    eq([m.calls.length, !!m.sched.runNow({ id }).refused], [1, true], 'which never runs');
    m.sched.stop();
  }

  /* ── Changing a task ── */
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() });
    eq(m.sched.update({ id, revision: 1, patch: { name: 'Renamed' } }), { revision: 1 }, 'a new name is no new revision');
    eq(m.sched.update({ id, revision: 1, patch: { schedule: every(30) } }), { revision: 2 }, 'a new schedule is');
    eq([m.store.task(id).approval, stateOf(m, id).nextDueAt], [{ state: 'approved', revision: 2, at: START }, START + 30 * MIN], 'approved as the user made it, its next slot from now');
    eq(m.sched.update({ id, revision: 1, patch: { prompt: 'x' } }), { conflict: 2 }, 'a change made to an older revision is refused with the current one');
    eq(!!m.sched.update({ id, revision: 2, patch: { revision: 9 } }).refused, true, 'a field that cannot be changed is refused');
    eq(!!m.sched.update({ id, revision: 2, patch: { schedule: { type: 'cron', cron: '99 * * * *' } } }).refused, true, 'and a schedule that is not one');
    eq(m.sched.update({ id, revision: 2, patch: { schedule: every(30) } }), { revision: 2 }, 'the same schedule again keeps its start and revision');
    eq([!!m.sched.create({ task: spec({ tz: 'Nowhere/City' }) }).refused, !!m.sched.create({ task: spec({ target: { kind: 'conversation', key: 'claude:a', engine: 'codex', sessionId: 'a' } }) }).refused,
      !!m.sched.create({ task: spec({ name: '' }) }).refused, !!m.sched.create({ task: spec({ maxRunMinutes: 0 }) }).refused], [true, true, true, true],
    'a task is refused for a zone, a target, a name or a time limit that is not valid');
    m.sched.stop();
  }

  /* ── Tasks shown and left alone ── */
  {
    const m = await started(make());
    const mine = m.sched.create({ task: spec() }).id;
    const other = 'b1b2c3d4e5f6', newer = 'c1b2c3d4e5f6';
    const t = m.store.task(mine);
    m.store.putTask(Object.assign({}, t, { id: other, machine: 'other-machine', machineLabel: 'elsewhere' }));
    m.store.putState(other, { status: 'active', nextDueAt: START + 10 * MIN, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    const newerFile = m.store.paths.fileOf(newer);
    writeJson(newerFile, Object.assign({}, t, { id: newer, format: 3, writer: {} }));
    const newState = m.store.paths.stateOf(newer);
    writeJson(newState, { format: 3, writer: {}, status: 'active', nextDueAt: START + 10 * MIN });
    const before = require('fs').readFileSync(newState, 'utf8');
    await m.clock.advance(11 * MIN);
    eq(m.calls.map((c) => c.id), [mine], 'only this machine\'s task of a format this build knows runs');
    const listed = Object.fromEntries(m.sched.list({}).tasks.map((x) => [x.task.id, x.readOnly]));
    eq([listed[mine], listed[other], listed[newer]], [null, 'machine-other', 'format-newer'], 'the others are listed as read-only, saying why');
    eq([!!m.sched.update({ id: other, revision: 1, patch: { name: 'x' } }).refused, !!m.sched.remove({ id: newer }).refused, !!m.sched.pause({ id: other }).refused,
      !!m.sched.runNow({ id: newer }).refused], [true, true, true, true], 'and cannot be changed, removed, paused or run from here');
    eq([require('fs').existsSync(newerFile), require('fs').readFileSync(newState, 'utf8') === before], [true, true], 'a file of a newer format is left as it was');
    const fresh = m.sched.create({ task: spec({ target: { kind: 'new', engine: 'codex', cwd: '/work/project', settings: { model: 'm' } } }) }).id;
    await m.clock.advance(20 * MIN);
    eq([m.calls.some((c) => c.id === fresh), m.sched.list({}).tasks.some((x) => x.task.id === fresh)], [false, true], 'a task that would open a new conversation is listed and not run');
    m.sched.stop();
  }

  /* ── Pausing, running now, seeing, removing; holding the host ── */
  {
    const m = await started(make());
    const { id } = m.sched.create({ task: spec() });
    const quiet = m.sched.create({ task: spec({ target: target(2), whenClosed: false }) }).id;
    eq(m.sched.holdsHost(), true, 'an active task that runs with VS Code closed holds the host');
    m.sched.pause({ id });
    eq([stateOf(m, id).status, stateOf(m, id).pausedReason, m.sched.holdsHost()], ['paused', 'user', false], 'paused, it does not; one set to run only with VS Code open never does');
    await m.clock.advance(31 * MIN);
    eq(outcomes(m, id), [], 'a paused task does not run');
    m.sched.resume({ id });
    eq(stateOf(m, id).nextDueAt, START + 40 * MIN, 'resumed, the slots that went by while it was paused are not run');
    const now = m.sched.runNow({ id });
    await flush();
    eq([now.runId.startsWith(`${id}-`), m.calls.filter((c) => c.id === id).map((c) => c.manual)], [true, [true]], 'run now runs it at once');
    eq(m.sched.pauseAll(), { paused: 2 }, 'pause all pauses every active task of this machine');
    const listed = m.sched.list({ folder: '/work/project' }).tasks.find((x) => x.task.id === id);
    eq([listed.unseen, listed.lastRuns.length, m.sched.list({ folder: '/elsewhere' }).tasks.length], [1, 1, 0], 'the list counts records not seen, and keeps to a folder');
    m.sched.markSeen({ id, runIds: [listed.lastRuns[0].runId] });
    eq(m.sched.list({}).tasks.find((x) => x.task.id === id).unseen, 0, 'records the user saw are not counted');
    eq(m.sched.remove({ id }), { deleted: true }, 'a task is removed');
    eq([m.store.task(id), m.store.runs(id)], [null, []], 'with its files');
    m.sched.remove({ id: quiet });
    m.sched.stop();
  }
  {
    const g = gate();
    const m = await started(make({ dispatch: g.fn }));
    const { id } = m.sched.create({ task: spec() });
    await m.clock.advance(11 * MIN);
    m.sched.remove({ id });
    g.ends[0]({ outcome: 'done' });
    await flush();
    eq([m.store.task(id), m.store.state(id), m.store.runs(id)], [null, null, []], 'a task removed while it runs leaves nothing behind when the run ends');
    m.sched.stop();
  }

  /* ── A reply's summary ── */
  eq(summaryOf('Deployed with key AKIAABCDEFGHIJKLMNOP and token=hunter2 ok\n\nSecond paragraph.'), 'Deployed with key [redacted] and [redacted] ok',
    'a run\'s summary is the first paragraph of its reply, what looks like a credential taken out');
  eq([summaryOf('x'.repeat(400)).length, summaryOf('see /home/someone/projects/agent-tower/src/schedules/scheduler.js'), summaryOf('id 3f9a1c2b7d4e5f60718293a4b5c6d7e8f9a0b1c2')],
    [300, 'see /home/someone/projects/agent-tower/src/schedules/scheduler.js', 'id [redacted]'], 'at most 300 characters; a path is kept, a long mix of letters and digits is not');
};
