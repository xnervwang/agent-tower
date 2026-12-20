// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the scheduled tasks take from each engine's description (src/engines/registry.js), on the host's side: the core
 * (src/schedules/scheduler.js), a run's sending (src/agent-host/schedule-dispatch.js) on a stand-in of the module API,
 * the Codex part of the host's delivery (src/agent-host/codex-deliver.js), and the host's open() of a conversation
 * (src/agent-host/host.js moduleApi) on a stand-in backend. One case for each rule:
 *   - a task of Claude Code, Codex or OpenCode runs while VS Code is closed unless told otherwise, holds the host and
 *     wants the system's entry, and is run at its slot;
 *   - a Codex conversation is handed a message into the turn that runs, the other engines' as they take it;
 *   - a run of a conversation the host does not have open opens it, then sends the prompt under the scheduled task's
 *     first line and ends done with the turn's reply;
 *   - the host's open() of an id with no engine asked opens it with the engine the router names.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const S = (f) => require(path.join(root, 'src', 'schedules', f));
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { createStore, writeJson } = S('store.js');
  const { createScheduler } = S('scheduler.js');
  const dispatchOf = H('schedule-dispatch.js');
  const codexDeliver = H('codex-deliver.js');
  const { scheduledPrefix } = require(path.join(root, 'chat', 'src', 'timer-line.js'));
  const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
  const START = Date.parse('2026-12-01T00:00:00Z');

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
    };
  }

  const IDS = { claude: '00000000-0000-4000-8000-0000000000c1', codex: '00000000-0000-7000-8000-0000000000d1', opencode: 'ses_0000000000000000000000ab', antigravity: '00000000-0000-4000-8000-0000000000a1' };
  const target = (engine, sessionId = IDS[engine]) => ({ kind: 'conversation', key: `${engine}:${sessionId}`, engine, sessionId, cwd: '/work/project' });
  const spec = (engine, over = {}) => Object.assign({ name: `${engine} task`, prompt: 'Look at the queue.', target: target(engine), schedule: { type: 'every', minutes: 10 }, tz: 'UTC' }, over);

  /* A scheduler on a store of its own, the switch on. */
  function make() {
    const clock = fakeClock(START);
    const base = tmp('sched-caps');
    const store = createStore({ base, info: { build: 'b0123456789a', version: '9.9.9', installed: 1 }, now: clock.now });
    store.ready();
    writeJson(path.join(store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true });
    const calls = [];
    const held = [];
    const wanted = [];
    const sched = createScheduler({ store, now: clock.now, timers: clock.timers, machine: 'test-machine', machineLabel: 'test', pid: 4242, alive: () => true,
      targetGone: async () => null, log: () => {}, onHold: (h) => held.push(h), onWant: (w) => wanted.push(w),
      dispatch: async (task) => { calls.push(task.target.engine); return { outcome: 'done', reason: null }; } });
    return { clock, base, store, sched, calls, held, wanted };
  }

  /* ── Claude Code, Codex and OpenCode run while VS Code is closed ── */
  for (const engine of ['claude', 'codex', 'opencode']) {
    const m = make();
    m.sched.start();
    await flush();
    const made = m.sched.create({ task: spec(engine) }, { kind: 'user' });
    const task = m.store.task(made.id);
    eq([task.whenClosed, m.sched.holdsHost(), m.sched.wantsEntry()], [true, true, true], `${engine}: a task runs while VS Code is closed unless told otherwise, holds the host and wants the entry`);
    await m.clock.advance(11 * 60e3);
    eq(m.calls, [engine], `${engine}: its slot runs it`);
    m.sched.stop();
  }

  /* ── The Codex part of the host's delivery ── */
  eq([codexDeliver.extra('codex'), codexDeliver.extra('claude'), codexDeliver.extra('opencode')], [{ followUp: 'steer' }, undefined, undefined],
    'a Codex conversation takes a message the host hands it into the turn that runs; the other engines\' take it as they do');

  /* ── A run on a stand-in of the module API ── */
  /* The module API of a host that has no window and does not have the conversation open until open() is called; its
     deliver() starts a turn that replies `reply`. `statuses` gives what record() says of the conversation's status, one
     answer after the other, the last one kept. */
  function fakeApi(engine, { windows = 0, statuses = ['idle'], reply = 'PONG' } = {}) {
    const id = IDS[engine], key = `${engine}:${id}`;
    const listeners = new Set();
    const said = { opened: [], delivered: [], records: 0 };
    let open = false;
    const emit = (ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    const api = {
      windows: () => windows,
      record: (k) => {
        if (!open || k !== key) return null;
        const status = statuses[Math.min(said.records++, statuses.length - 1)];
        return { key, id, engine, cwd: '/work/project', status, permission: null };
      },
      open: async (...args) => { said.opened.push(args); open = true; },
      onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      deliver: async (k, text, extra) => {
        said.delivered.push({ key: k, text, extra });
        setImmediate(() => { emit({ type: 'turnStart' }); emit({ type: 'userMessage', text }); emit({ type: 'text', delta: reply }); emit({ type: 'turnEnd', reason: 'endTurn' }); });
        return { outcome: 'submitted' };
      },
    };
    return { api, said, key };
  }
  const runOf = (engine, more = {}) => ({ id: 'aaaaaaaaaaa1', name: 'Morning triage', revision: 1, target: target(engine), permission: { recorded: '' }, trust: null, ...more });
  const dispatcher = (api) => dispatchOf.create({ api, settleMs: 0, pollMs: 10, trustOf: () => ({ state: 'trusted' }), archived: () => false, closedTemporary: () => false, realpath: (p) => p });

  for (const engine of ['claude', 'codex', 'opencode']) {
    const f = fakeApi(engine);
    const r = await dispatcher(f.api)(runOf(engine), { prompt: 'Reply with the single word PONG.' });
    eq([r.outcome, r.reason, r.conversationKey, r.summary, f.said.opened.map((a) => a[0]), f.said.delivered.length, String((f.said.delivered[0] || {}).text || '').startsWith(scheduledPrefix('Morning triage'))],
      ['done', null, f.key, 'PONG', [IDS[engine]], 1, true],
      `${engine}: a run opens the conversation the host does not have open, sends the prompt under the task's first line, and ends done with the reply`);
  }

  /* ── The host's open() ── */
  {
    const { dirs } = H('dirs.js');
    const { createHost } = H('host.js');
    const d = dirs(path.join(tmp('caps-open'), 'agent-tower'));
    const asked = [];
    const backend = {
      ownerOf: async () => 'opencode',
      engineOf: () => 'opencode',
      session: async (id) => { asked.push(id); throw Object.assign(new Error('the stand-in opens nothing'), { code: 'notFound' }); },
      engines: () => [],
      listSessions: async () => [],
    };
    const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 600000, noWindowWaitMs: 600000, makeBackend: () => backend,
      noWindowConfigure: async () => ({ params: { engines: {} } }), onExit: () => {} });
    try {
      await host.listen();
      const api = host.moduleApi();
      await api.loadWithoutWindow();
      let code = '';
      try { await api.open(IDS.claude); } catch (e) { code = String((e && e.code) || ''); }
      eq([asked, code], [[IDS.claude], 'notFound'], 'the host\'s open() of an id with no engine asked opens it with the engine the router names');
    } finally { await host.close({}).catch(() => {}); }
  }
  await wait(1);
};
