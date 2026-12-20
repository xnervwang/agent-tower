// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core of the scheduled tasks (src/schedules/scheduler.js) for a task that starts a new conversation each time
 * (target kind 'new'), on a clock the checks move, the windows' switch for those on. One case for each rule:
 *   - it runs at its slots only while the switch for new conversations is on as well; a one-time one whose time comes
 *     while it is off is not run and says why;
 *   - it runs while VS Code is closed unless told otherwise where the host can start a new conversation of its agent
 *     with no window (registry startsWithoutWindow), holds the host and wants the entry; one of an agent the host
 *     cannot is set not to, and a request asking for it is refused;
 *   - a run is told the conversation the task's latest run started (previousKey) and keeps the one it starts in its
 *     record at once, while still dispatched (onConversation), so that a host gone then leaves it named;
 *   - of the conversations its runs started, those of the latest 20 runs are kept and each one older is handed once to
 *     onRetire; the user's delete hands every one left, a model's (none of the user's tasks: a model's own) hands none;
 *   - the user's confirmation that its conversations run every tool unasked is kept, also when a run keeps the mode.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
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

  const fresh = (engine = 'codex', settings = { model: 'm', effort: 'high', permissionMode: 'ask' }) => ({ kind: 'new', engine, cwd: '/work/project', settings });
  const spec = (over = {}) => Object.assign({ name: 'Fresh start', prompt: 'Look at the queue.', target: fresh(), schedule: { type: 'every', minutes: 10 }, tz: 'UTC' }, over);

  /* A scheduler on a store of its own; `newOn` the switch for new conversations. Each run starts conversation
     codex:c<n> and hands it at once, then ends as `ends` says. */
  function make({ newOn = true, ends = null } = {}) {
    const clock = fakeClock(START);
    const store = createStore({ base: tmp('sched-new-core'), info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    const sw = (on) => writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, newConversations: on });
    sw(newOn);
    const runs = [], retired = [], recorded = [];
    let n = 0;
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => { throw new Error('a task that starts a new conversation has no conversation to be gone'); }, log: () => {},
      onRetire: (task, keys) => retired.push({ id: task.id, keys }),
      dispatch: async (task, run) => {
        const key = `codex:c${++n}`;
        runs.push({ previousKey: run.previousKey, hasHook: typeof run.onConversation === 'function' });
        run.onConversation(key);
        recorded.push((store.runs(task.id).find((x) => x.doc.runId === run.runId) || { doc: {} }).doc);
        return ends ? ends(key) : { outcome: 'done', reason: null, conversationKey: key, summary: 'PONG' };
      } });
    return { clock, store, sched, runs, retired, recorded, sw };
  }

  /* ── The switch for new conversations ── */
  {
    const m = make({ newOn: false });
    m.sched.start();
    await flush();
    const { id } = m.sched.create({ task: spec() }, { kind: 'user' });
    await m.clock.advance(25 * MIN);
    eq(m.runs.length, 0, 'while the switch for new conversations is off, the task does not run');
    m.sw(true);
    await m.clock.advance(10 * MIN);
    eq(m.runs.length, 1, 'once it is on, the task runs at its next slot');
    eq(m.sched.list({}).newConversations, true, 'and the list says it is on');
    const once = m.sched.create({ task: spec({ name: 'Once', schedule: { type: 'at', at: '2026-12-01T01:00' } }) }, { kind: 'user' });
    m.sw(false);
    await m.clock.advance(30 * MIN);
    const last = m.store.runs(once.id).map((x) => x.doc);
    eq([last.length, last[0] && last[0].outcome, String((last[0] && last[0].reason) || ''), m.store.state(once.id).status],
      [1, 'discarded', 'switched-off: tasks that start a new conversation were turned off when it came', 'missed'],
      'a one-time one whose time comes while it is off is not run, and its record says those tasks were off');
    m.sched.remove({ id });
    m.sched.stop();
  }

  /* ── Running while VS Code is closed ── */
  {
    const m = make();
    m.sched.start();
    await flush();
    const made = m.sched.create({ task: spec() }, { kind: 'user' });
    eq([m.store.task(made.id).whenClosed, m.sched.holdsHost(), m.sched.wantsEntry()], [true, true, true],
      'a task that starts a new Codex conversation runs while VS Code is closed unless told otherwise, holds the host and wants the entry');
    const why = (r) => String((r && r.refused) || '').split(':')[0];
    const agy = m.sched.create({ task: spec({ name: 'Antigravity', target: fresh('antigravity', {}) }) }, { kind: 'user' });
    eq(m.store.task(agy.id).whenClosed, false, 'one of an agent the host cannot start with no window runs only while VS Code is open');
    eq(why(m.sched.create({ task: spec({ target: fresh('antigravity', {}), whenClosed: true }) }, { kind: 'user' })), 'closed-unsupported', 'asked to run while VS Code is closed, it is refused');
    const moved = m.sched.update({ id: made.id, revision: 1, patch: { target: fresh('antigravity', {}) } }, { kind: 'user' });
    eq([moved.revision, m.store.task(made.id).whenClosed], [2, false], 'a task whose agent changes to one the host cannot start with no window is set to run only while VS Code is open');
    m.sched.stop();
  }

  /* ── The conversation a run starts ── */
  {
    const m = make();
    m.sched.start();
    await flush();
    const { id } = m.sched.create({ task: spec() }, { kind: 'user' });
    await m.clock.advance(21 * MIN);
    eq(m.runs.map((r) => [r.previousKey, r.hasHook]), [['', true], ['codex:c1', true]], 'a run is told the conversation the task\'s latest run started');
    eq(m.recorded.map((d) => [d.outcome, d.conversationKey]), [['dispatched', 'codex:c1'], ['dispatched', 'codex:c2']],
      'the conversation a run starts is in its record at once, while it is still dispatched');
    eq(m.store.runs(id).map((x) => x.doc.conversationKey), ['codex:c1', 'codex:c2'], 'and stays there once the run ended');
    m.sched.stop();
  }

  /* ── Keeping the latest 20 ── */
  {
    const m = make();
    m.sched.start();
    await flush();
    const { id } = m.sched.create({ task: spec() }, { kind: 'user' });
    await m.clock.advance(20 * 10 * MIN + MIN);
    eq([m.runs.length, m.retired.length], [20, 0], 'twenty runs keep their twenty conversations');
    await m.clock.advance(20 * MIN);
    eq(m.retired, [{ id, keys: ['codex:c1'] }, { id, keys: ['codex:c2'] }], 'each run past twenty hands the oldest conversation once, to be archived');
    eq(m.store.runs(id).filter((x) => x.doc.retired === true).map((x) => x.doc.conversationKey), ['codex:c1', 'codex:c2'], 'and its record is marked so');
    m.retired.length = 0;
    m.sched.remove({ id });
    eq([m.retired.length, m.retired[0] && m.retired[0].keys.length, m.retired[0] && m.retired[0].keys[0], !!m.store.task(id)], [1, 20, 'codex:c3', false],
      'the user\'s delete hands every conversation of it not handed yet');
    m.sched.stop();
  }
  {
    const m = make();
    m.sched.start();
    await flush();
    const failing = m.sched.create({ task: spec({ name: 'Fails' }) }, { kind: 'user' });
    m.sched.runNow({ id: failing.id });
    await m.clock.advance(MIN);
    m.sched.remove({ id: failing.id });
    eq(m.retired.map((r) => r.keys), [['codex:c1']], 'a run that started a conversation hands it on the user\'s delete whatever its outcome');
    m.sched.stop();
  }

  /* ── The user's confirmation that its conversations run every tool unasked ── */
  {
    const m = make();
    m.sched.start();
    await flush();
    const { id } = m.sched.create({ task: spec({ target: fresh('claude', { permissionMode: 'bypassPermissions' }), permission: { recorded: '', unasked: true } }) }, { kind: 'user' });
    eq(m.store.task(id).permission, { recorded: '', unasked: true }, 'the user\'s confirmation that its conversations run every tool unasked is kept');
    eq(m.sched.notePermission(id, 1, 'bypassPermissions'), true, 'a run keeps the mode its conversation started in');
    eq(m.store.task(id).permission, { recorded: 'bypassPermissions', unasked: true }, 'and the confirmation stays with it');
    const plain = m.sched.create({ task: spec({ permission: { recorded: '', unasked: 'yes' } }) }, { kind: 'user' });
    eq(m.store.task(plain.id).permission, { recorded: '' }, 'anything but true is no confirmation');
    m.sched.stop();
  }
};
