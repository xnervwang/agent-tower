// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent that asks to run a command once the turn of the parent that started it is over, against the
 * stand-in app-server (test/fake-codex/cxbgstop.js): the parent's page (chat/src/ui/view-model.js) shows the request
 * with no turn of the parent's running, so that its background agents panel (chat/media/codex-agents.js) still lists
 * the sub-agent once the request is answered, and nothing of the parent's runs after Stop all or a stop; and the
 * conversation list (chat/src/host/session-manager.js) has the parent stopped once the request is answered.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const agentsPanel = require(path.join(root, 'chat', 'media', 'codex-agents.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const log = path.join(tmp('cxbgstop'), 'requests.jsonl');
  const extra = path.join(root, 'test', 'fake-codex', 'cxbgstop.js');
  const until = async (test) => { for (let i = 0; i < 300 && !(await test()); i++) await wait(10); return test(); };
  const engine = createEngine({
    log: () => {},
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra } }],
    env: process.env,
  });
  /* The parent's page from its events, as the chat tab draws it, and what its background agents panel shows with the
     sub-agent `kid` named Hume, active or done. */
  const page = (events) => [{ type: 'ui.agent', engine: 'codex' }, ...events].reduce((st, ev) => vm.reduce(st, ev, 1797000400000), vm.initialState());
  const look = (events, kid, active) => {
    const s = page(events);
    const h = vm.head(s);
    const p = agentsPanel.panelOf([{ id: kid, name: 'Hume', status: active ? 'active' : 'done' }], s.items, true);
    return { status: h.status, runs: h.runs, working: h.turnStartedAt != null, shown: p.shown, rows: p.rows.map((a) => a.name), canStopAll: p.canStopAll };
  };
  /* The conversation list's row of a conversation given `events`, as the window's session manager reads it. */
  const listed = async (events) => {
    let fire = null;
    const manager = createSessionManager({
      info: async (id) => ({ id, cwd: '/w', status: 'idle' }),
      makeConversation: async ({ id }) => ({ id, engine: 'codex', on(fn) { fire = fn; return { dispose() {} }; }, send: () => Promise.resolve(), abort() {}, dispose() {} }),
      now: () => 1797000400000,
    });
    const id = '01a2bbbb-0000-7000-8000-0000000000b1';
    await manager.open(id);
    for (const ev of events) fire(ev);
    return manager.snapshot(id).activity;
  };
  const started = async () => {
    const parent = await engine.createSession('/w', {});
    const pev = [];
    parent.on((ev) => pev.push(ev));
    const ended = await parent.send('bgask spawn');
    const kid = (pev.find((e) => e.type === 'subagent') || {}).childId;
    return { parent, pev, ended, kid };
  };
  const asked = async ({ parent, pev }) => {
    await parent._server.request('test/bgAsk', { threadId: parent.id });
    await until(() => pev.some((e) => e.type === 'permission'));
    return pev.find((e) => e.type === 'permission');
  };
  try {
    /* ── answered: Allow once, then Stop all ── */
    const a = await started();
    eq([a.ended && a.ended.reason, typeof a.kid], ['endTurn', 'string'], "the parent's turn spawns the sub-agent and ends while it works");
    eq(look(a.pev, a.kid, true), { status: 'idle', runs: false, working: false, shown: true, rows: ['Hume'], canStopAll: true },
      'the panel lists the sub-agent, with Stop all, while the parent runs nothing');
    const working = await listed(a.pev);
    eq(working, 'background', 'and the conversation list has the parent with work in the background');
    const req = await asked(a);
    eq([req.subagent && req.subagent.childId === a.kid, req.request && req.request.command], [true, 'sleep 40'], "the sub-agent's request comes to the parent, naming it");
    eq(look(a.pev, a.kid, true), { status: 'waiting', runs: true, working: false, shown: false, rows: ['Hume'], canStopAll: true },
      'while it waits the parent waits for the user with no turn of its own, and the panel is put away under the card');
    await a.parent.respondPermission(req.requestId, 'allowOnce');
    await until(() => a.pev.some((e) => e.type === 'permissionSettled'));
    /* permissionSettled goes out before the answer is written to the app-server: read what it got once it has it. */
    let got = [];
    await until(async () => (got = (await a.parent._server.request('test/bgLog', {})).answers).length >= 1);
    eq(got, ['accept'], 'Allow once approves the command');
    eq(look(a.pev, a.kid, true), { status: 'idle', runs: false, working: false, shown: true, rows: ['Hume'], canStopAll: true },
      'answered, the panel lists the sub-agent again and the parent shows no turn at work');
    eq(await listed(a.pev), working, 'and the conversation list has it as before the request, not working');
    const before = a.pev.length;
    await a.parent.stopSubagents();
    await until(() => a.pev.slice(before).some((e) => e.type === 'subagent' && e.status === 'stopped'));
    const stops = (await a.parent._server.request('test/bgLog', {})).stops;
    eq(stops.map((x) => Object.keys(x)[0]), ['clean', 'interrupt'], "Stop all stops the sub-agent's command, then its turn, as Codex's panel does");
    eq(look(a.pev, a.kid, false), { status: 'idle', runs: false, working: false, shown: false, rows: [], canStopAll: false },
      "after Stop all the panel goes with the stopped sub-agent, as Codex's does, and nothing of the parent's runs: no Working, the send button");
    eq(await listed(a.pev), 'stopped', 'and the conversation list has it stopped');
    a.parent.dispose();

    /* ── stopped while the request waits ── */
    const b = await started();
    const breq = await asked(b);
    eq(look(b.pev, b.kid, true).runs, true, 'while the request waits, the stop button stops the parent');
    await b.parent.abort();
    await until(() => b.pev.some((e) => e.type === 'permissionSettled' && e.requestId === breq.requestId));
    await until(() => b.pev.some((e) => e.type === 'subagent' && e.status === 'stopped'));
    eq(look(b.pev, b.kid, false), { status: 'idle', runs: false, working: false, shown: false, rows: [], canStopAll: false },
      'and once stopped the request is answered, the sub-agent stopped, and nothing runs any more');
    eq(await listed(b.pev), 'stopped', 'the conversation list has it stopped');
    b.parent.dispose();
  } finally {
    await engine.dispose();
  }
};
