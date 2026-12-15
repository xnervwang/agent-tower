// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation of the conversation host that stops at a permission request, a question with a form or a plan to
 * approve while no page of it is open, as after a reload whose tab has not been clicked: the host's state file says it
 * waits, and for what, which the session list's rows of a conversation no page shows are read from, so that its dot,
 * Needs you and the status bar count show it. A window that opens it afterwards, as a page does once its tab is clicked,
 * gets the request still open in the events it draws, and answering there ends the turn. Then the rows the Claude Code
 * and Codex sources give for such a conversation of theirs, from the same state (chat/src/host/engine-source.js); the
 * OpenCode source's are in chat/test/host/session-source.test.js. With the fake engine of test/fake-host-engine.js.
 */
const fs = require('fs');
const path = require('path');

/* The three boxes: the script that stops at it, the wait the host reports, the request the page draws, the answer. */
const BOXES = [
  { name: 'permission request', script: 'ask', kind: 'permission', tool: 'bash',
    open: (it) => it.kind === 'permission' && !it.request.plan, answer: (c, id) => c.respondPermission(id, 'allowOnce') },
  { name: 'question with a form', script: 'askform', kind: 'question', tool: 'question',
    open: (it) => it.kind === 'question' && it.fields.length === 1, answer: (c, id) => c.respondQuestion(id, { db: 'postgres' }) },
  { name: 'plan to approve', script: 'askplan', kind: 'plan', tool: 'ExitPlanMode',
    open: (it) => it.kind === 'permission' && it.request.plan === '# Plan', answer: (c, id) => c.respondPermission(id, 'allowOnce') },
];

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs, instanceDirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { readStates } = H('state.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { hostConversations } = require(path.join(root, 'chat', 'src', 'host', 'host-states.js'));
  const { reduceAll } = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { historyFor } = require(path.join(root, 'chat', 'src', 'host', 'history.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-waiting-boxes');
  const d = dirs(base);
  const fake = createFakeEngine();
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 60000, idleHostMs: 60000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
    onExit: () => {} });
  const window = () => remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
  const w1 = window();
  const w2 = window();
  try {
    await host.listen();
    const stateFile = instanceDirs(d, host.instanceId).state;
    const stated = (id) => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')).conversations[`opencode:${id}`] || null; } catch (_) { return null; } };
    for (const box of BOXES) {
      /* The window that had it open lets go of it, as one reloading does, while it waits. */
      const c1 = await w1.createSession(base, {});
      await c1.history();
      const seen = [];
      c1.on((ev) => seen.push(ev));
      c1.send(box.script);
      const asked = await until(() => seen.find((e) => e.type === 'permission' || e.type === 'question'));
      c1.dispose();
      const away = await until(() => { const r = stated(c1.id); return r && r.state === 'waiting' && r.attached === 0 ? r : null; }, 3000);
      eq([!!asked, away && away.waitingFor && away.waitingFor.kind, away && away.waitingFor && away.waitingFor.tool], [true, box.kind, box.tool],
        `a conversation waiting at a ${box.name} with no window on it stays waiting in the host, whose state file says for what`);
      const row = hostConversations({ instancesDir: d.instances, engine: 'opencode', readStates }).find((r) => r.id === c1.id);
      eq(row && [row.state, row.waitingFor.kind], ['waiting', box.kind], `and the rows of a conversation no page shows read that wait from it (${box.name})`);

      /* A page made afterwards draws the request open, and answering there ends the turn. */
      const c2 = await w2.session(c1.id);
      const events = await c2.history();
      const after = [];
      c2.on((ev) => after.push(ev));
      /* As the page replays them (chat/index.js show()). */
      const view = reduceAll(historyFor(events).events);
      const pending = view.pending[asked.requestId];
      const item = pending ? view.items.find((it) => it.id === pending) : null;
      eq([!!item && box.open(item), item ? item.decision : 'none', c2.status], [true, null, 'waiting'],
        `a page made once its tab is clicked draws the ${box.name} still open, unanswered`);
      eq(box.answer(c2, asked.requestId), true, `and takes its answer (${box.name})`);
      const ended = await until(() => after.find((e) => e.type === 'turnEnd'));
      const done = await until(() => { const r = stated(c1.id); return r && r.state !== 'waiting' ? r : null; }, 3000);
      eq([!!ended, done && done.state], [true, 'stopped'], `which ends the turn, and the host's state file says so (${box.name})`);
      c2.dispose();
    }
  } finally {
    await w1.dispose();
    await w2.dispose();
    await host.close();
  }

  /* The Claude Code and Codex sources' rows of such conversations, with no page of them here. */
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { needsYou, dialogOf } = require(path.join(root, 'src', 'session-rules.js'));
  const CC = 'c1a0d000-1111-4222-8333-44445555660';
  const CX = '01a20000-0000-7000-8000-00000000c0e';
  const ids = BOXES.flatMap((b, i) => [{ id: `${CC}${i}`, engine: 'claude', box: b }, { id: `${CX}${i}`, engine: 'codex', box: b }]);
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
  const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
  const rows = ids.map((x) => ({ id: x.id, engine: x.engine, title: `${x.engine} at a ${x.box.name}`, cwd: '/w', createdAt: 10, lastActiveAt: 20, status: 'idle', lastUserAt: 15 }));
  const all = registerAll({
    vscode, core, folders: () => ['/w'], log: () => {}, env: {}, home: tmp('host-waiting-boxes-home'),
    backend: { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: (id) => (ids.find((x) => x.id === id) || {}).engine || '' },
    manager: { has: () => false, snapshot: () => null, list: () => [], panelOf: () => null, send() {}, onDidChange: () => ({ dispose() {} }) },
    open: async () => true, create: async () => '', shownIn: () => 'tab', isChatTab: () => false, sessionOfUri: () => '',
    hosted: async (engine) => ids.filter((x) => x.engine === engine).map((x) => ({ id: x.id, state: 'waiting', waitingFor: { kind: x.box.kind, tool: x.box.tool } })),
  });
  try {
    for (const engine of ['claude', 'codex']) {
      const source = registered.find((s) => s.id === (engine === 'claude' ? 'claude-code' : 'codex'));
      const listed = source ? (await source.listSessions({ folders: ['/w'] })).sessions : [];
      const got = ids.filter((x) => x.engine === engine).map((x) => {
        const r = listed.find((s) => s.sessionId === x.id);
        return r ? [r.activity, r.waitingFor && r.waitingFor.kind, needsYou(r), dialogOf(r)] : null;
      });
      eq(got, BOXES.map((b) => ['waiting', b.kind, true, true]),
        `a ${engine === 'claude' ? 'Claude Code' : 'Codex'} conversation waiting in the host at a permission request, a question or a plan, with no page here, is listed waiting for it, needing the user`);
    }
  } finally {
    all.dispose();
  }
};
