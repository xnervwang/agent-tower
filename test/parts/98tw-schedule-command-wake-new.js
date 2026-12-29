// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A task that runs a command and wakes a new conversation each time with its result, ordinary or temporary, in the core
 * of the scheduled tasks (src/schedules/scheduler.js), with stand-ins for the host's commands and for the dispatch, and
 * a clock the checks move: what such a task is (its needs, its target), that it runs only while the tasks that start a
 * new conversation do; the conversation each wake starts, kept in the newest run's record and in the task's state; the
 * one its latest wake started handed to the next wake, which waits while that one runs and is tried again once its
 * turn ends; wakes merged while they wait, and given up once the task wakes another; of the conversations its wakes
 * started the latest 20 kept and older ones archived, also once their runs' records went to the history, every one
 * when the task is deleted, and none of a task whose new conversations are temporary.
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
      timers: { setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { at: t + Math.max(0, Number(ms) || 0), fn }); return id; }, clearTimeout: (id) => { timers.delete(id); } },
      async advance(ms) {
        const end = t + ms;
        for (;;) {
          await flush();
          let next = null;
          for (const [id, x] of timers) if (x.at <= end && (!next || x.at < next[1].at || (x.at === next[1].at && id < next[0]))) next = [id, x];
          if (!next) break;
          t = Math.max(t, next[1].at); timers.delete(next[0]); next[1].fn();
        }
        t = end; await flush();
      },
    };
  }
  function fakeCommands() {
    const runs = [];
    return { runs, run: (task, run) => new Promise((resolve) => runs.push({ id: task.id, task, run, end: resolve })), adopt: async () => ({ lost: true }), stop: () => '', sweep: () => {} };
  }
  /* The dispatch: 'sent' starts a conversation (n-1, n-2, ...), hands the message over and its turn ends done; a
     function or an object answers as given; `always` once the answers run out. */
  function fakeDispatch() {
    const calls = [], answers = [];
    let started = 0;
    const d = { calls, answers, always: null };
    d.fn = async (task, run) => {
      calls.push({ task, run });
      const a = answers.length ? answers.shift() : d.always || 'sent';
      if (typeof a === 'function') return a(task, run);
      if (a === 'sent') {
        const key = `claude:n-${++started}`;
        if (run.onConversation) run.onConversation(key);
        if (run.onHanding && run.onHanding() === false) return { outcome: 'skipped', reason: 'host-stopped: not to be sent', conversationKey: key };
        if (run.onSubmitted) run.onSubmitted();
        return { outcome: 'done', reason: null, summary: 'Looked at it.', conversationKey: key };
      }
      return a;
    };
    return d;
  }
  function make(opts = {}) {
    const clock = fakeClock(opts.start || START);
    const base = tmp('sched-wake-new');
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), Object.assign({ format: 1, writer: {}, enabled: true, runInBackground: true, commands: true, newConversations: true }, opts.enabled || {}));
    const cmds = fakeCommands();
    const d = fakeDispatch();
    const idles = [], retired = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true, platform: 'linux',
      targetGone: async () => false, log: () => {}, commands: cmds, dispatch: d.fn, onIdle: (key, fn) => idles.push({ key, fn }), onRetire: (task, keys) => retired.push(keys) });
    return { clock, store, sched, cmds, d, idles, retired };
  }
  const every = (m) => ({ type: 'every', minutes: m });
  const fresh = (over = {}) => Object.assign({ kind: 'new', engine: 'claude', cwd: '/work/notes', settings: { model: '', effort: '', permissionMode: '' } }, over);
  const cmd = (over = {}) => Object.assign({ kind: 'command', name: 'Nightly build watch', command: { line: './check.sh --since 1d', cwd: '/work/project', timeoutMinutes: 30 },
    target: fresh(), wake: { when: 'failure' }, prompt: 'The build check failed. Find the cause.', schedule: every(10), tz: 'UTC' }, over);
  const recs = (m, id) => m.store.runs(id).map((r) => r.doc);
  const wakes = (m, id) => recs(m, id).map((r) => (r.wake ? r.wake.state : '-'));
  const result = (code) => ({ outcome: code === 0 ? 'done' : 'failed', reason: code === 0 ? null : `exit: code ${code}`, summary: 'x',
    command: { exitCode: code, tail: code === 0 ? '' : `error ${code}\n`, news: code !== 0, log: '/logs/a.log', bytes: 12, activeMs: 72000 } });
  async function runOnce(m, r) {
    const n = m.cmds.runs.length;
    await m.clock.advance(10 * MIN);
    const x = m.cmds.runs[n];
    if (!x) return null;
    x.end(r);
    await flush();
    return x;
  }

  /* ── What such a task is ── */
  {
    const m = make();
    m.sched.start();
    const made = m.sched.create({ task: cmd() });
    const t = m.store.task(made.id);
    eq([typeof made.id, t.needs, t.target.kind, t.target.cwd, t.command.cwd, t.wake, t.whenClosed], ['string', ['wake-new'], 'new', '/work/notes', '/work/project', { when: 'failure' }, true],
      'it is made, needing waking a new conversation, its folder its command\'s and the new conversation\'s its own, running while VS Code is closed');
    const temp = m.store.task(m.sched.create({ task: cmd({ target: fresh({ temporary: true }) }) }).id);
    eq([temp.needs, temp.target.temporary], [['wake-new'], true], 'one whose new conversations are temporary needs the same');
    eq((m.sched.create({ task: cmd({ prompt: '' }) }).refused || '').split(':')[0], 'prompt', 'it needs its message as one that wakes an existing conversation does');
    const u = m.sched.update({ id: made.id, revision: 1, patch: { target: { kind: 'none' } } });
    const n = m.store.task(made.id);
    eq([u.revision, n.needs, n.wake, n.prompt], [2, undefined, undefined, ''], 'changed to wake nobody, it has no need, condition or message');
    const v = m.sched.update({ id: made.id, revision: 2, patch: { target: fresh({ cwd: '/work/other' }), prompt: 'Look.', wake: { when: 'always' } } });
    eq([v.revision, m.store.task(made.id).needs, m.store.task(made.id).target.cwd], [3, ['wake-new'], '/work/other'], 'and changed back to wake a new one, with its message, it needs it again');
    m.sched.stop();
  }

  /* ── Only while the tasks that start a new conversation run ── */
  {
    const m = make({ enabled: { newConversations: false } });
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(1 * MIN);
    await m.clock.advance(10 * MIN);
    eq([m.cmds.runs.length, recs(m, id).length], [0, 0], 'with those turned off its command does not run, as a task that starts one does not');
    writeJson(path.join(m.store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, commands: true, newConversations: true });
    await m.sched.tick();
    await m.clock.advance(10 * MIN);
    eq(m.cmds.runs.length, 1, 'turned on, it runs');
    m.sched.stop();
  }

  /* ── The conversation each wake starts ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(1 * MIN);
    await runOnce(m, result(2));
    const c = m.d.calls[0];
    eq([c.run.wake, c.task.target.kind, c.task.trust, c.run.previousKey, typeof c.run.onConversation, typeof c.run.onHanding, typeof c.run.onSubmitted],
      [true, 'new', null, '', 'function', 'function', 'function'], 'the wake goes to the dispatch as a run that starts a new conversation, none before it, with no folder of its own to check');
    const r = recs(m, id)[0];
    eq([r.wake.state, r.wake.payload.target, r.conversationKey, m.store.state(id).wakeStarted], ['sent', 'new:claude:/work/notes', 'claude:n-1', ['claude:n-1']],
      'it is sent; the record and the task\'s state name the conversation it started');
    await runOnce(m, result(3));
    eq([m.d.calls[1].run.previousKey, recs(m, id)[1].conversationKey, m.store.state(id).wakeStarted], ['claude:n-1', 'claude:n-2', ['claude:n-1', 'claude:n-2']],
      'the next wake is told the conversation the one before started, and starts its own');
    m.sched.stop();
  }

  /* ── While the conversation the latest wake started still runs ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(1 * MIN);
    await runOnce(m, result(2));
    m.d.always = { outcome: 'skipped', reason: 'previous-running: the conversation its latest run started (claude:n-1) still runs' };
    await runOnce(m, result(3));
    const st = m.store.state(id);
    eq([wakes(m, id), st.wakePending && st.wakePending.count, st.wakeFailures, m.idles.map((x) => x.key), st.status], [['sent', 'pending'], 1, undefined, ['claude:n-1'], 'active'],
      'it waits, pending and not counted as a failure, for the turn of the one before to end');
    await runOnce(m, result(4));
    eq([wakes(m, id), m.d.calls.slice(1).every((c) => c.run.previousKey === 'claude:n-1')], [['sent', 'pending', 'pending'], true], 'the next result waits with it');
    m.d.always = null;
    const calls = m.d.calls.length;
    m.idles[0].fn();
    await flush();
    const last = m.d.calls[m.d.calls.length - 1];
    eq([wakes(m, id), m.d.calls.length - calls, last.run.previousKey, recs(m, id)[2].conversationKey, m.store.state(id).wakePending], [['sent', 'merged', 'sent'], 1, 'claude:n-1', 'claude:n-2', undefined],
      'once that turn has ended both go as one message to the one conversation it starts, named in the newest record');
    m.sched.stop();
  }

  /* ── Held while the tasks that start a new conversation are off ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(1 * MIN);
    m.d.always = { outcome: 'skipped', reason: 'no-window: Claude Code cannot start a conversation while no VS Code window is open' };
    await runOnce(m, result(2));
    const held = m.sched.holdsHost();
    writeJson(path.join(m.store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, commands: true, newConversations: false });
    await m.sched.tick();
    await m.clock.advance(1 * MIN);
    m.d.always = null;
    const calls = m.d.calls.length;
    await m.clock.advance(3 * MIN);
    eq([wakes(m, id), m.d.calls.length - calls, held, m.sched.holdsHost()], [['pending'], 0, true, false],
      'turned off while a wake waits, it starts no conversation for it, and the wake no longer keeps the host up');
    m.sched.stop();
  }

  /* ── Given up once the task wakes another ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd() });
    await m.clock.advance(1 * MIN);
    m.d.always = { outcome: 'skipped', reason: 'no-window: Claude Code cannot start a conversation while no VS Code window is open' };
    await runOnce(m, result(2));
    eq(wakes(m, id), ['pending'], 'a wake that waits for a window is pending');
    m.sched.update({ id, revision: 1, patch: { target: fresh({ cwd: '/work/other' }) } });
    await m.clock.advance(1 * MIN);
    eq([wakes(m, id), m.d.calls.length], [['given-up'], 1], 'its task changed to start its conversations in another folder, it is given up, not sent there');
    m.sched.stop();
  }

  /* ── Of the conversations its wakes started, the latest 20 kept ── */
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd({ wake: { when: 'always' } }) });
    await m.clock.advance(1 * MIN);
    await runOnce(m, result(0));
    /* Its run's record goes to the history, as one does past the latest the store keeps; the state still names it. */
    for (let i = 0; i < 5; i++) await runOnce(m, result(0, {}));
    m.store.prune(id, 1);
    eq([recs(m, id).some((r) => r.conversationKey === 'claude:n-1'), m.store.state(id).wakeStarted.length, m.retired.length], [false, 6, 0], 'six kept while their records are gone but one');
    for (let i = 0; i < 15; i++) await runOnce(m, result(0));
    eq([m.store.state(id).wakeStarted.length, m.store.state(id).wakeStarted[0], m.retired], [20, 'claude:n-2', [['claude:n-1']]],
      'the 21st archives the oldest, whose record went before it');
    m.sched.remove({ id });
    eq(m.retired.length === 2 && m.retired[1].length === 20 && m.retired[1][0] === 'claude:n-2' && m.retired[1][19] === 'claude:n-21', true, 'deleted, the task archives every one left');
    m.sched.stop();
  }
  {
    const m = make();
    m.sched.start();
    const { id } = m.sched.create({ task: cmd({ wake: { when: 'always' }, target: fresh({ temporary: true }) }) });
    await m.clock.advance(1 * MIN);
    for (let i = 0; i < 22; i++) await runOnce(m, result(0));
    m.sched.remove({ id });
    eq([m.d.calls.length, m.retired], [22, []], 'one whose new conversations are temporary archives none: they are deleted');
    m.sched.stop();
  }
};
