// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent that asks to run a command while the turn of the parent that started it runs, and the parent's
 * turn then ends, against the stand-in app-server (test/fake-codex/cxbgstop.js, "bgask inturn"). The request belongs
 * to the sub-agent's own thread, as on Codex's page, so the end of the parent's turn leaves it open: the engine
 * (src/engines/codex/conversation.js) does not answer it, the parent's page (chat/src/ui/view-model.js) keeps its card,
 * the conversation list (chat/src/host/session-manager.js) has the parent waiting, and the conversation host's record
 * (src/agent-host/journal.js) and a window's view of it (src/agent-host/remote.js) keep it open, so that Allow once or
 * Decline answers the sub-agent. Answered, the page and the list are as after a request that came once the parent's
 * turn was over (test/parts/96zp-cxbgstop-subagent-ask.js). A request of the parent's own still ends with its turn.
 */
const path = require('path');

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const agentsPanel = require(path.join(root, 'chat', 'media', 'codex-agents.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const J = H('journal.js');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'cxbgstop.js');
  const chan = (log) => ({ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } });
  const until = async (test) => { for (let i = 0; i < 300 && !(await test()); i++) await wait(10); return test(); };
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* The parent's page from its events, as the chat tab draws it: its head, its background agents panel with the
     sub-agent `kid` named Hume, active or done, and the card of request `requestId`. */
  const page = (events) => [{ type: 'ui.agent', engine: 'codex' }, ...events].reduce((st, ev) => vm.reduce(st, ev, 1797000400000), vm.initialState());
  const look = (events, kid, active, requestId) => {
    const s = page(events);
    const h = vm.head(s);
    const p = agentsPanel.panelOf([{ id: kid, name: 'Hume', status: active ? 'active' : 'done' }], s.items, true);
    const card = s.items.find((it) => it && it.kind === 'permission' && it.requestId === requestId);
    return { status: h.status, runs: h.runs, working: h.turnStartedAt != null, shown: p.shown, rows: p.rows.map((a) => a.name), canStopAll: p.canStopAll,
      card: card ? { open: s.pending[requestId] === card.id, decision: card.decision, from: card.subagent ? card.subagent.title : '' } : null };
  };
  /* The conversation list's row of a conversation given `events`, as the window's session manager reads it. */
  const listed = async (events) => {
    let fire = null;
    const manager = createSessionManager({
      info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
      makeConversation: async ({ id }) => ({ id, engine: 'codex', on(fn) { fire = fn; return { dispose() {} }; }, send: () => Promise.resolve(), abort() {}, dispose() {} }),
      now: () => 1797000400000,
    });
    const id = '01a2bbbb-0000-7000-8000-0000000000b2';
    await manager.open(id);
    for (const ev of events) fire(ev);
    const snap = manager.snapshot(id);
    return { activity: snap.activity, waitingFor: snap.waitingFor ? snap.waitingFor.kind : '' };
  };
  /* The requests the conversation host's record holds open after `events`. */
  const held = (events, engine = 'codex') => {
    const into = { open: new Map(), background: new Map() };
    for (const ev of events) J.foldPending(into, ev, engine);
    return [...into.open.keys()];
  };

  /* The answers the stand-in's sub-agents got, once there are `n` of them: an answer reaches the app-server after its
     settled event. */
  const answers = async (parent, n) => {
    let got = [];
    await until(async () => (got = (await parent._server.request('test/bgLog', {})).answers).length >= n);
    return got;
  };

  /* ---------- the engine, the page and the list ---------- */
  const engine = createEngine({ log: () => {}, channels: () => [chan(path.join(tmp('cxbgstop2'), 'requests.jsonl'))], env: process.env });
  const asked = async () => {
    const parent = await engine.createSession('/w', {});
    const pev = [];
    parent.on((ev) => pev.push(ev));
    const ended = await parent.send('bgask inturn');
    const kid = (pev.find((e) => e.type === 'subagent') || {}).childId;
    const req = pev.find((e) => e.type === 'permission') || {};
    const order = pev.filter((e) => e.type === 'permission' || e.type === 'turnEnd').map((e) => e.type);
    return { parent, pev, ended, kid, req, order };
  };
  try {
    /* ── asked while the parent's turn runs, which then ends; Allow once, then Stop all ── */
    const a = await asked();
    eq([a.ended && a.ended.reason, typeof a.kid, a.order], ['endTurn', 'string', ['permission', 'turnEnd']],
      "the parent's turn spawns the sub-agent, whose request comes while the turn runs, and then the turn ends");
    eq([a.req.subagent && a.req.subagent.childId === a.kid, a.req.request && a.req.request.command], [true, 'sleep 40'], "the request names the sub-agent it came from");
    eq([a.pev.some((e) => e.type === 'permissionSettled'), (await a.parent._server.request('test/bgLog', {})).answers], [false, []],
      "the end of the parent's turn does not answer the sub-agent's request: Codex gets no cancel");
    eq(a.parent.waitingKind, 'permission', 'and the parent still has it open');
    eq(look(a.pev, a.kid, true, a.req.requestId), { status: 'waiting', runs: true, working: false, shown: false, rows: ['Hume'], canStopAll: true,
      card: { open: true, decision: null, from: 'Sleep task' } },
    "the page keeps the card open after the parent's turn, the panel put away under it, and shows no turn at work");
    eq(await listed(a.pev), { activity: 'waiting', waitingFor: 'permission' }, 'the conversation list has the parent waiting for the approval');
    eq(held(a.pev), [a.req.requestId], "the conversation host's record keeps the request open past the turn's end");
    eq(a.parent.respondPermission(a.req.requestId, 'allowOnce'), true, 'Allow once is taken after the turn has ended');
    await until(() => a.pev.some((e) => e.type === 'permissionSettled'));
    eq(await answers(a.parent, 1), ['accept'], 'and goes to the sub-agent: its command is approved');
    eq(look(a.pev, a.kid, true, a.req.requestId), { status: 'idle', runs: false, working: false, shown: true, rows: ['Hume'], canStopAll: true,
      card: { open: false, decision: 'allowOnce', from: 'Sleep task' } },
    'answered, the panel lists the sub-agent again and the parent shows no turn at work');
    eq(await listed(a.pev), { activity: 'background', waitingFor: '' }, 'the conversation list has it with work in the background, not working');
    eq(held(a.pev), [], 'and the record holds no request open');
    const before = a.pev.length;
    await a.parent.stopSubagents();
    await until(() => a.pev.slice(before).some((e) => e.type === 'subagent' && e.status === 'stopped'));
    eq(look(a.pev, a.kid, false, a.req.requestId).shown, false, 'after Stop all the panel goes with the stopped sub-agent');
    eq((await listed(a.pev)).activity, 'stopped', 'and the conversation list has the parent stopped');
    a.parent.dispose();

    /* ── the same, declined ── */
    const b = await asked();
    eq(b.order, ['permission', 'turnEnd'], 'a second sub-agent asks while its parent runs, and the turn ends');
    eq(b.parent.respondPermission(b.req.requestId, 'deny'), true, 'Decline is taken after the turn has ended');
    await until(() => b.pev.some((e) => e.type === 'permissionSettled'));
    eq((await answers(b.parent, 2)).slice(-1), ['decline'], 'and the sub-agent gets the decline');
    eq(look(b.pev, b.kid, true, b.req.requestId), { status: 'idle', runs: false, working: false, shown: true, rows: ['Hume'], canStopAll: true,
      card: { open: false, decision: 'deny', from: 'Sleep task' } },
    'declined, the card says so, the panel lists the sub-agent and the parent runs nothing');
    eq((await listed(b.pev)).activity, 'background', 'the conversation list has it with work in the background');
    b.parent.dispose();

    /* ── asked while the parent runs, and the app-server exits after the turn has ended ── */
    const c = await asked();
    eq(c.order, ['permission', 'turnEnd'], 'a third sub-agent asks while its parent runs, and the turn ends');
    const pid = c.parent._server && c.parent._server.pid;
    eq(typeof pid, 'number', 'the conversation has its app-server');
    process.kill(pid, 'SIGKILL');
    await until(() => c.pev.some((e) => e.type === 'permissionSettled'));
    eq([c.pev.some((e) => e.type === 'permissionSettled'), c.parent.waitingKind || ''], [true, ''],
      'once the app-server has exited the request is answered: nothing is left to take an answer');
    eq(look(c.pev, c.kid, false, c.req.requestId).card, { open: false, decision: 'deny', from: 'Sleep task' }, 'and the page closes its card');
    eq(held(c.pev), [], 'and the record holds no request open');
    c.parent.dispose();
  } finally {
    await engine.dispose();
  }

  /* ---------- a request of the parent's own still ends with its turn ---------- */
  {
    const own = [{ type: 'turnStart', turnId: 't-own', at: 1797000300000 },
      { type: 'permission', requestId: 'own-1', request: { kind: 'command', tool: 'Bash', summary: 'ls', command: 'ls' } },
      { type: 'turnEnd', turnId: 't-own', reason: 'endTurn', at: 1797000301000 }];
    const s = page(own);
    const card = s.items.find((it) => it && it.kind === 'permission');
    eq([card && card.decision, Object.keys(s.pending).length, vm.head(s).status], ['cancelled', 0, 'idle'], "a Codex request of the parent's own is cancelled with its turn on the page");
    eq([(await listed(own)).activity, held(own)], ['stopped', []], 'and in the conversation list and the record');
    const opencode = [{ type: 'turnStart', turnId: 't-oc', at: 1797000300000 },
      { type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'bash', summary: 'ls' }, subagent: { childId: 'ses_kid', title: 'Explore' } },
      { type: 'turnEnd', turnId: 't-oc', reason: 'endTurn', at: 1797000301000 }];
    const so = [{ type: 'ui.agent', engine: 'opencode' }, ...opencode].reduce((st, ev) => vm.reduce(st, ev, 1797000400000), vm.initialState());
    eq([Object.keys(so.pending).length, held(opencode, 'opencode')], [0, []],
      "an OpenCode sub-agent's request still ends with the turn it came in, as its engine cancels it then");
  }

  /* ---------- through the conversation host and a window ---------- */
  if (process.platform === 'win32') { note('the host part starts the stand-in app-server as on Linux and macOS'); return; }
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const base = tmp('cxbgstop2-host');
  const d = dirs(base);
  const c1 = chan(path.join(base, 'requests.jsonl'));
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { codex: { channels: () => [c1], env: process.env, log: () => {} } } }), onExit: () => {} });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000,
    engines: { codex: { channels: () => [c1], storageDir: base, codexSettings: () => ({}) } } });
  try {
    const c = await w.createSession(tmp('cxbgstop2-work'), {});
    await c.history();
    const heard = [];
    c.on((ev) => heard.push(ev));
    const end = await withTimeout(c.send('bgask inturn'), 8000, 'the turn through the host');
    const req = heard.find((ev) => ev.type === 'permission');
    eq([end && end.reason, !!(req && req.subagent)], ['endTurn', true], "through the host, the sub-agent's request comes in the parent's turn, which ends");
    const rec = [...host.records.values()].find((r) => r && r.journal);
    eq(rec ? rec.journal.pending().open.map((ev) => ev.requestId) : 'no record', [req && req.requestId], "the host's record keeps it open over the turn's end");
    eq(c.respondPermission(req && req.requestId, 'allowOnce'), true, 'the window takes Allow once after the turn has ended');
    await withTimeout(until(() => heard.some((ev) => ev.type === 'permissionSettled')), 8000, 'the answer through the host');
    const settled = heard.find((ev) => ev.type === 'permissionSettled');
    eq([settled && settled.decision, rec ? rec.journal.pending().open.length : -1, c.respondPermission(req && req.requestId, 'deny')], ['allowOnce', 0, false],
      'its end reaches the window, the host keeps no request open, and a second answer is not taken');
    c.dispose();
  } catch (e) {
    bad(`a sub-agent's request past its parent's turn through the host: ${(e && e.stack) || e}`);
  } finally {
    await w.dispose();
    host.close({});
  }
};
