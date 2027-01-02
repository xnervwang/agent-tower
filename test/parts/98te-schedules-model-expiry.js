// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long a model's scheduled task lasts (src/schedules/scheduler.js, src/agent-host/schedule-requests.js fieldsOf):
 * one never ends unless the model gives expires_in_days, which counts from the request and may be any number of days
 * more than 0 up to a bound that is only there to keep the end a date (MAX_DAYS); 0 names no end, so an update takes the
 * end away with it. A task kept with an end, as earlier versions made each model's task, ends then: nothing moves it.
 * The approval dialog of the Scheduled tasks view says `Ends: never` or the end in UTC, and the chat page's card has no
 * end for the first (its `expires` empty, which the card shows as Never) and the end's time for the second.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const requests = require(path.join(root, 'src', 'agent-host', 'schedule-requests.js'));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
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
  const key = (n) => `claude:${sid(n)}`;
  const target = (n = 1) => ({ kind: 'conversation', key: key(n), engine: 'claude', sessionId: sid(n), cwd: '/work/project' });
  const every = (m) => ({ type: 'every', minutes: m });
  const spec = (over = {}) => Object.assign({ name: 'Task', prompt: 'Look at the queue.', target: target(1), schedule: every(720), tz: 'UTC' }, over);
  const by = (n) => ({ kind: 'model', key: key(n) });
  const word = (r) => (r && typeof r.refused === 'string' ? r.refused.split(':')[0] : '');

  /* A scheduler on the store in `base` (a new one when not given), its clock at `at`. */
  function make(base = tmp('sched-expiry'), at = START) {
    const clock = fakeClock(at);
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    const calls = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242,
      alive: () => true, targetGone: async () => false, log: () => {}, limits: { tickMs: HOUR },
      dispatch: async (task) => { calls.push(task.id); return { outcome: 'done', reason: 'ok' }; } });
    return { base, clock, store, sched, calls };
  }
  const started = async (m) => { m.sched.start(); await flush(); return m; };

  /* ── The tools' expires_in_days ── */
  {
    const now = () => START;
    const f = (call, op = 'create') => requests.fieldsOf(Object.assign(op === 'create' ? { name: 'N', prompt: 'P', every_minutes: 10 } : {}, call), op, { now, zone: 'UTC' });
    eq('expiresAt' in f({}), false, 'a create that gives no expires_in_days names no end');
    eq([f({ expires_in_days: 45 }).expiresAt, f({ expires_in_days: 400 }).expiresAt, f({ expires_in_days: 1.5 }).expiresAt], [START + 45 * DAY, START + 400 * DAY, START + 1.5 * DAY],
      'more than 30 days is taken as given, counted from the request');
    eq([f({ expires_in_days: 0 }), f({ expires_in_days: 0 }, 'update'), f({ expires_in_days: 3 }, 'update')],
      [{ schedule: every(10), name: 'N', prompt: 'P', tz: 'UTC', expiresAt: null }, { expiresAt: null }, { expiresAt: START + 3 * DAY }],
      '0 names no end, in a create or an update; a number of days in an update counts from the update');
    eq('expiresAt' in f({}, 'update'), false, 'an update that gives none leaves the end as it is');
    const why = (d) => String(f({ expires_in_days: d }).refused || '').split(':')[0];
    eq([why(-1), why('3'), why(true), why(Infinity), why(NaN), why(requests.MAX_DAYS + 1), why(requests.MAX_DAYS)], ['expiry', 'expiry', 'expiry', 'expiry', 'expiry', 'expiry', ''],
      'what is not 0 or a number of days more than 0 is refused, and so is more than the bound');
    eq([requests.MAX_DAYS >= 100 * 366, /^\d{4}-/.test(new Date(Date.now() + requests.MAX_DAYS * DAY).toISOString())], [true, true],
      'the bound lies far beyond any task\'s life, and the end it allows is still a date of four-digit year');
  }

  /* ── A model's task ends only when it says so ── */
  {
    const m = await started(make());
    const never = m.sched.create({ task: spec({ name: 'Never' }) }, by(1)).id;
    const ends = m.sched.create({ task: spec({ name: 'Ends', expiresAt: START + 45 * DAY }) }, by(1)).id;
    eq([m.store.task(never).expiresAt, m.store.task(ends).expiresAt], [null, START + 45 * DAY], 'a model\'s task that names no end has none; one that names its end keeps it');
    eq(!!m.sched.create({ task: spec({ name: 'Null', expiresAt: null }) }, by(1)).id, true, 'one that says it has no end is made too');
    eq([word(m.sched.create({ task: spec({ expiresAt: START - 1 }) }, by(1))), word(m.sched.create({ task: spec({ expiresAt: 'soon' }) }, by(1)))], ['expiry', 'expiry'],
      'one that ended already, or whose end is no instant, is refused');
    m.sched.approve({ id: never, revision: 1 });
    m.sched.approve({ id: ends, revision: 1 });
    await flush();
    await m.clock.advance(40 * DAY);
    eq([m.store.state(never).status, m.store.state(ends).status, m.calls.filter((x) => x === never).length >= 79], ['active', 'active', true],
      'forty days on both are active, and the one with no end still runs');
    await m.clock.advance(6 * DAY);
    eq([m.store.state(never).status, m.store.state(ends).status], ['active', 'expired'], 'past its end the one that named it has expired; the other goes on');
    m.sched.stop();
  }

  /* ── A model's change of the end ── */
  {
    const m = await started(make());
    const ends = m.sched.create({ task: spec({ name: 'Ends', expiresAt: START + 2 * DAY }) }, by(1)).id;
    const never = m.sched.create({ task: spec({ name: 'Never' }) }, by(1)).id;
    m.sched.approve({ id: ends, revision: 1 });
    m.sched.approve({ id: never, revision: 1 });
    await flush();
    eq(m.sched.update({ id: ends, revision: 1, patch: { expiresAt: null } }, by(1)), { revision: 2 }, 'a model may take its task\'s end away');
    eq([m.store.task(ends).expiresAt, m.store.task(ends).approval.state, m.store.state(ends).status], [null, 'pending', 'pending'], 'which is a new revision that waits for the user\'s approval');
    eq(m.sched.update({ id: never, revision: 1, patch: { expiresAt: START + 3 * DAY } }, by(1)), { revision: 2 }, 'and give one with no end an end');
    m.sched.approve({ id: ends, revision: 2 });
    m.sched.approve({ id: never, revision: 2 });
    await flush();
    await m.clock.advance(3 * DAY + MIN);
    eq([m.store.state(ends).status, m.store.state(never).status], ['active', 'expired'], 'the one whose end went goes on past it; the other ends at its new end');
    m.sched.stop();
  }

  /* ── A task kept with an end ends then ── */
  {
    const a = await started(make());
    const id = a.sched.create({ task: spec({ name: 'Kept' }) }, by(1)).id;
    a.sched.approve({ id, revision: 1 });
    await flush();
    a.sched.stop();
    /* As an earlier version kept each model's task: an end seven days after the request, approved. */
    const kept = a.store.task(id);
    a.store.putTask(Object.assign({}, kept, { expiresAt: START + 7 * DAY }));
    const b = await started(make(a.base, START + HOUR));
    eq(b.store.task(id).expiresAt, START + 7 * DAY, 'a scheduler that starts on it leaves its end as it was');
    await b.clock.advance(7 * DAY);
    eq(b.store.state(id).status, 'expired', 'and it expires then');
    b.sched.stop();
  }

  /* ── What the approval dialog and the chat page's card say of the end ── */
  {
    const m = await started(make());
    const call = (more) => Object.assign({ name: 'N', prompt: 'P', every_minutes: 60 }, more);
    const fieldsFor = (more) => requests.fieldsOf(call(more), 'create', { now: m.clock.now, zone: 'UTC' });
    const never = m.sched.create({ task: Object.assign(fieldsFor({ name: 'Never ends' }), { target: target(1) }) }, by(1)).id;
    const ends = m.sched.create({ task: Object.assign(fieldsFor({ name: 'Ends later', expires_in_days: 45 }), { target: target(1) }) }, by(1)).id;
    const list = m.sched.list({}, { kind: 'user' });
    m.sched.stop();

    const P = require(path.join(root, 'src', 'scheduled-tasks', 'page.js'));
    const page = P.pageOf(list, key(1), { on: true, now: START, machine: 'test-machine', trusted: true, background: true, host: { state: 'ok', reason: '' },
      titleOf: () => ({ title: 'Queue desk', sourceId: 'claude-code', sessionId: sid(1) }), readerZone: 'UTC' });
    const expires = (name) => (page.asks.find((a) => a.name === name) || {}).expires;
    eq([expires('Never ends'), expires('Ends later')], ['', 'Fri, Jan 15, 2027, 00:00 UTC'], 'the card has no end for the first, which it shows as Never, and the end\'s time for the second');

    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    fake.fresh(root);
    const { vscode, control } = fake.create();
    const undo = fake.install(vscode);
    try {
      const W = require(path.join(root, 'src', 'scheduled-tasks', 'window.js'));
      control.state.config['agentTower.chat.scheduledTasks'] = true;
      const link = () => ({
        running: async () => true,
        module: async (name) => (name === 'schedules.list' ? JSON.parse(JSON.stringify(list)) : {}),
        onConnect: () => ({ dispose() {} }),
        onModuleEvent: () => ({ dispose() {} }),
        dispose() {},
      });
      const dialogs = [];
      const info = vscode.window.showInformationMessage;
      vscode.window.showInformationMessage = (message, ...rest) => { const o = rest.find((x) => x && typeof x === 'object'); if (o && o.modal) dialogs.push([message, o.detail]); return info(message, ...rest); };
      const w = W.create({ vscode, context: { globalState: fake.memento() }, say: () => {}, trusted: () => true, folders: () => ['/work/project'],
        rows: () => [{ sourceId: 'claude-code', sessionId: sid(1), title: 'Queue desk', cwd: '/work/project', label: 'Claude Code' }], others: () => [],
        front: () => ({}), link, base: tmp('sched-expiry-window'), now: () => START, machine: 'test-machine', stopped: () => false, pollMs: 3600e3 });
      const view = { visible: true, badge: undefined, got: null, webview: { options: {}, html: '', cspSource: 'x', postMessage: () => true, onDidReceiveMessage: (fn) => { view.got = fn; } },
        onDidChangeVisibility: () => {}, onDidDispose: () => {} };
      await wait(30);
      control.state.webviews['agentTower.scheduledTasks'].resolveWebviewView(view);
      await wait(30);
      for (const id of [never, ends]) { await view.got({ type: 'act', act: 'approve', id }); await wait(40); }
      const endOf = (name) => { const d = dialogs.find((x) => x[0].includes(`"${name}"`)); return d ? String(d[1]).split('\n').find((l) => l.startsWith('Expires: ')) : ''; };
      eq([endOf('Never ends'), endOf('Ends later')], ['Expires: Never', 'Expires: Fri, Jan 15, 2027, 00:00 UTC'], 'the approval dialog says the task never expires, or when it does, as the card says it');
      w.dispose();
    } finally { undo(); }
  }
};
