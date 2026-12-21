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

  /* ── The user's answer to running tasks while VS Code is closed: only while it is open ── */
  {
    const m = make();
    m.sched.start();
    await flush();
    m.sched.create({ task: spec('claude') }, { kind: 'user' });
    eq(m.sched.holdsHost(), true, 'an active task that runs while VS Code is closed holds the host');
    const answer = (autostart) => writeJson(path.join(m.store.root, 'enabled.json'), { format: 1, writer: {}, enabled: true, runInBackground: true, autostart });
    answer(false);
    await m.sched.tick();
    eq([m.sched.holdsHost(), m.held[m.held.length - 1], m.sched.wantsEntry()], [false, false, true],
      'once the user chose to run tasks only while VS Code is open, it no longer holds the host, which ends with the last window, and the host is told; the task still wants the entry, which the answer keeps out');
    answer(true);
    await m.sched.tick();
    eq([m.sched.holdsHost(), m.held[m.held.length - 1]], [true, true], 'the user allowing it again, it holds the host again');
    m.sched.stop();
  }

  /* ── A task of an agent this build does not know ── */
  {
    const m = make();
    const id = 'bbbbbbbbbbb1';
    /* As a newer build that knows the agent writes it: of this build's format, this machine's. */
    m.store.putTask({ id, revision: 1, name: 'Elsewhere', machine: 'test-machine', machineLabel: 'test', prompt: 'Look at the queue.',
      target: { kind: 'conversation', key: 'gemini:abc', engine: 'gemini', sessionId: 'abc', cwd: '/work/project' }, schedule: { type: 'every', minutes: 10, from: START }, tz: 'UTC',
      catchUp: true, whenClosed: true, maxRunMinutes: 120, expiresAt: null, permission: { recorded: '' }, trust: null, createdBy: { kind: 'user' },
      approval: { state: 'approved', revision: 1, at: START }, createdAt: START, updatedAt: START });
    m.store.putState(id, { status: 'active', pausedReason: null, nextDueAt: START + 10 * 60e3, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    m.sched.start();
    await flush();
    await m.clock.advance(11 * 60e3);
    const item = m.sched.list({}).tasks.find((x) => x.task.id === id);
    const why = (r) => String((r && r.refused) || '').split(':')[0];
    eq([item && item.readOnly, m.calls, m.sched.holdsHost(), m.sched.wantsEntry(), why(m.sched.runNow({ id })), why(m.sched.pause({ id })),
      why(m.sched.update({ id, revision: 1, patch: { name: 'Renamed' } })), why(m.sched.remove({ id })), !!m.store.task(id)],
    ['agent-unknown', [], false, false, 'agent-unknown', 'agent-unknown', 'agent-unknown', 'agent-unknown', true],
    'a task of an agent this build does not know is shown read-only: never run, nor run by another agent, changed or removed, and it keeps no host');
    eq(why(m.sched.create({ task: spec('gemini', { target: { kind: 'conversation', key: 'gemini:abc', engine: 'gemini', sessionId: 'abc', cwd: '/work/project' } }) }, { kind: 'user' })),
      'agent-unknown', 'a request for a task of an agent this build does not know is refused');
    m.sched.stop();
  }

  /* ── An agent whose conversations the host cannot continue with no window ── */
  {
    const m = make();
    m.sched.start();
    await flush();
    const why = (r) => String((r && r.refused) || '').split(':')[0];
    const made = m.sched.create({ task: spec('antigravity') }, { kind: 'user' });
    eq([m.store.task(made.id).whenClosed, m.sched.holdsHost(), m.sched.wantsEntry()], [false, false, false],
      'a task of an agent the host cannot continue with no window runs only while VS Code is open unless told otherwise, and keeps no host nor wants the entry');
    eq(why(m.sched.create({ task: spec('antigravity', { whenClosed: true }) }, { kind: 'user' })), 'closed-unsupported', 'asked to run while VS Code is closed, it is refused');
    const byModel = { kind: 'model', key: target('antigravity').key, permission: '', trust: { trusted: true, realPath: '/work/project', at: START } };
    const asked = m.sched.create({ task: spec('antigravity', { name: 'Asked for' }) }, byModel);
    eq(m.store.task(asked.id).whenClosed, false, 'a model\'s task of such an agent is made to run only while VS Code is open');
    const mine = m.sched.create({ task: spec('claude') }, { kind: 'user' });
    const moved = m.sched.update({ id: mine.id, revision: 1, patch: { target: target('antigravity') } }, { kind: 'user' });
    eq([moved.revision, m.store.task(mine.id).whenClosed], [2, false], 'a task whose conversation changes to such an agent\'s is set to run only while VS Code is open, as a new revision');
    eq(why(m.sched.update({ id: made.id, revision: 1, patch: { whenClosed: true } }, { kind: 'user' })), 'closed-unsupported', 'and a change that asks it to run while VS Code is closed is refused');
    m.sched.stop();
  }
  {
    const m = make();
    const id = 'bbbbbbbbbbb2';
    /* A task of such an agent set to run while VS Code is closed, kept from a build that let it. */
    m.store.putTask({ id, revision: 1, name: 'Kept', machine: 'test-machine', machineLabel: 'test', prompt: 'Look at the queue.', target: target('antigravity'),
      schedule: { type: 'every', minutes: 10, from: START }, tz: 'UTC', catchUp: true, whenClosed: true, maxRunMinutes: 120, expiresAt: null, permission: { recorded: '' }, trust: null,
      createdBy: { kind: 'user' }, approval: { state: 'approved', revision: 1, at: START }, createdAt: START, updatedAt: START });
    m.store.putState(id, { status: 'active', pausedReason: null, nextDueAt: START + 10 * 60e3, offsetMs: 0, lastRun: null, failures: { class: null, count: 0 } });
    m.sched.start();
    await flush();
    eq([m.sched.holdsHost(), m.sched.wantsEntry()], [false, false], 'one kept from before set to run while VS Code is closed keeps no host and wants no entry');
    await m.clock.advance(11 * 60e3);
    eq(m.calls, ['antigravity'], 'its slot is handed to the run all the same, which decides by the windows open then');
    m.sched.stop();
  }

  /* ── The Codex part of the host's delivery ── */
  eq([codexDeliver.extra('codex'), codexDeliver.extra('claude'), codexDeliver.extra('opencode')], [{ followUp: 'steer' }, undefined, undefined],
    'a Codex conversation takes a message the host hands it into the turn that runs; the other engines\' take it as they do');
  {
    const { WAKEUP_PREFIX } = require(path.join(root, 'chat', 'src', 'timer-line.js'));
    const scheduled = `${scheduledPrefix('Morning triage')}Look at the queue.`;
    eq([codexDeliver.extra('codex', scheduled), codexDeliver.extra('codex', 'Look at the queue.'), codexDeliver.extra('codex', `${WAKEUP_PREFIX}Look again.`),
      codexDeliver.extra('claude', scheduled), codexDeliver.extra('opencode', scheduled)],
    [{ followUp: 'steer', turnTrigger: 'agent_tower_schedule' }, { followUp: 'steer' }, { followUp: 'steer' }, undefined, undefined],
    'a scheduled task\'s message starts a Codex turn named as Agent Tower\'s schedule\'s; no other message does, and no other engine is given it');
  }

  /* ── A run on a stand-in of the module API ── */
  /* The module API of a host that has `windows` windows and does not have the conversation open until open() is
     called; its deliver() is answered by the events events(text) gives, by default a turn that replies `reply`.
     `statuses` gives what record() says of the conversation's status, one answer after the other, the last one kept;
     said.seen has each, and the deliveries the last one seen before each. */
  function fakeApi(engine, { windows = 0, statuses = ['idle'], reply = 'PONG', events = null } = {}) {
    const id = IDS[engine], key = `${engine}:${id}`;
    const listeners = new Set();
    const said = { opened: [], delivered: [], seen: [] };
    let open = false;
    const emit = (ev) => { for (const fn of [...listeners]) fn({ key, ev }); };
    const turn = (text) => [{ type: 'turnStart' }, { type: 'userMessage', text }, { type: 'text', delta: reply }, { type: 'turnEnd', reason: 'endTurn' }];
    const api = {
      windows: () => windows,
      record: (k) => {
        if (!open || k !== key) return null;
        const status = statuses[Math.min(said.seen.length, statuses.length - 1)];
        said.seen.push(status);
        return { key, id, engine, cwd: '/work/project', status, permission: null };
      },
      open: async (...args) => { said.opened.push(args); open = true; },
      onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      deliver: async (k, text, extra) => {
        said.delivered.push({ key: k, text, extra, after: said.seen[said.seen.length - 1] });
        setImmediate(() => { for (const ev of (events || turn)(text)) emit(ev); });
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
    eq([f.said.opened[0] && f.said.opened[0][1], f.said.delivered[0] && f.said.delivered[0].extra], [{ engine }, undefined],
      `${engine}: it opens the conversation with its task's engine alone, and adds nothing of an engine's own to the message`);
  }

  /* With no window, an agent the host cannot continue a conversation of without one. */
  {
    const f = fakeApi('antigravity');
    const r = await dispatcher(f.api)(runOf('antigravity'), { prompt: 'Look at the queue.' });
    eq([r.outcome, String(r.reason || '').split(':')[0], f.said.opened.length, f.said.delivered.length], ['skipped', 'no-window', 0, 0],
      'with no VS Code window open, a run of an agent the host cannot continue a conversation of without one is skipped, no-window, touching nothing');
    const g = fakeApi('antigravity', { windows: 1 });
    const s = await dispatcher(g.api)(runOf('antigravity'), { prompt: 'Look at the queue.' });
    eq([s.outcome, g.said.delivered.length], ['done', 1], 'with a window open it goes on');
    const u = fakeApi('claude');
    const x = await dispatcher(u.api)(runOf('claude', { target: { kind: 'conversation', key: 'gemini:abc', engine: 'gemini', sessionId: 'abc', cwd: '/work/project' } }), { prompt: 'Look.' });
    eq([x.outcome, String(x.reason || '').split(':')[0], u.said.opened.length], ['skipped', 'agent-unknown', 0], 'a run of an agent the registry does not have opens nothing');
  }

  /* With no window, a task kept to VS Code being open: one set to run only while it is open, or every task once the user
     chose that, is skipped although the host could continue its conversation; with a window open it runs. */
  {
    const f = fakeApi('claude');
    const r = await dispatcher(f.api)(runOf('claude', { whenClosed: false }), { prompt: 'Look at the queue.' });
    eq([r.outcome, String(r.reason || '').split(':')[0], f.said.opened.length, f.said.delivered.length], ['skipped', 'no-window', 0, 0],
      'with no VS Code window open, a run of a task set to run only while VS Code is open is skipped, no-window, touching nothing');
    let only = true;
    const kept = (api) => dispatchOf.create({ api, settleMs: 0, pollMs: 10, trustOf: () => ({ state: 'trusted' }), archived: () => false, closedTemporary: () => false, realpath: (p) => p, onlyWhileOpen: () => only });
    const g = fakeApi('claude');
    const x = await kept(g.api)(runOf('claude'), { prompt: 'Look at the queue.' });
    eq([x.outcome, String(x.reason || '').split(':')[0], g.said.opened.length, g.said.delivered.length], ['skipped', 'no-window', 0, 0],
      'and so is a run of a task set to run while VS Code is closed, once the user chose to run tasks only while VS Code is open');
    const h = fakeApi('claude', { windows: 1 });
    const y = await kept(h.api)(runOf('claude', { whenClosed: false }), { prompt: 'Look at the queue.' });
    eq([y.outcome, h.said.delivered.length], ['done', 1], 'with a window open both run');
    only = false;
    const k = fakeApi('claude');
    const z = await kept(k.api)(runOf('claude'), { prompt: 'Look at the queue.' });
    eq([z.outcome, k.said.delivered.length], ['done', 1], 'the user allowing it, a task set to run while VS Code is closed runs with no window');
  }

  /* A turn begun as the run is about to send. */
  {
    /* What record() says: on opening, when the wait ends, as the run is about to send, and after. */
    const f = fakeApi('claude', { statuses: ['idle', 'idle', 'working', 'idle'] });
    const r = await dispatcher(f.api)(runOf('claude'), { prompt: 'Reply with the single word PONG.' });
    eq([r.outcome, f.said.delivered.length, f.said.seen.indexOf('working') >= 0, f.said.delivered[0] && f.said.delivered[0].after], ['done', 1, true, 'idle'],
      'to a conversation that takes a message into the turn that runs, a run that finds a turn begun waits for it, and sends once none runs');
    const q = fakeApi('opencode', { statuses: ['idle', 'idle', 'working'], events: (text) => [
      { type: 'userMessage', text, held: true }, { type: 'text', delta: 'The turn before.' }, { type: 'turnEnd', reason: 'endTurn' },
      { type: 'turnStart' }, { type: 'userMessage', text }, { type: 'text', delta: 'PONG' }, { type: 'turnEnd', reason: 'endTurn' }] });
    const s = await dispatcher(q.api)(runOf('opencode'), { prompt: 'Reply with the single word PONG.' });
    eq([s.outcome, s.summary, q.said.delivered.length, q.said.delivered[0] && q.said.delivered[0].after], ['done', 'PONG', 1, 'working'],
      'to one that keeps it for a turn of its own, the run sends it, and its turn is the one after the running one');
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
      code = '';
      try { await api.open(IDS.claude, { engine: 'claude' }); } catch (e) { code = String((e && e.code) || ''); }
      eq([asked, code], [[IDS.claude], 'notFound'], 'asked to open it with one engine, it does not when the router names another: no other engine is asked');
      try { await api.open(IDS.claude, { engine: 'opencode' }); } catch (_) { /* the stand-in opens nothing */ }
      eq(asked, [IDS.claude, IDS.claude], 'with the engine the router names, it opens it');
    } finally { await host.close({}).catch(() => {}); }
  }
  await wait(1);
};
