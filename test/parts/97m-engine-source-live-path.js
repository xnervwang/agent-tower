// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code row's `live` (src/engines/contract.js listSessions) on its whole way to the session list: through the
 * chat pages' backend (chat/src/host/backend.js normInfo) and their source (chat/src/host/engine-source.js) to a row of
 * src/session-list.js. Its tab closed while its engine runs a turn in it, the row is drawn running with no tab open
 * (one the engine keeps idle is closed from when its tab closed, as the Claude Code panel's is: 92u-session-live.js);
 * once the engine stops its program, which changes nothing but `live`, and says so for that conversation alone
 * (changed({ sessionId })), the list reads the row again on its own and draws it closed. Against stand-ins for VS Code, Agent Tower and the engine module.
 */
const path = require('path');

const CC = 'c1a0d000-1111-4222-8333-44445555aa01';

module.exports = async ({ eq, root, tmp, wait }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
  const { createBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const until = async (f, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(50); } };

  const { vscode, control } = fake.create({ trusted: true });
  const folder = tmp('live-path-ws');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  const row = { id: CC, title: 'Parser', cwd: folder, createdAt: 1, lastActiveAt: Date.now() - 60e3, status: 'working', live: true };
  let lists = 0;
  const changes = new Set();
  const backend = createBackend({ load: () => ({
    create: () => ({
      listSessions: async () => { lists++; return [Object.assign({}, row)]; },
      onDidChangeSessions: (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; },
      engineOf: (id) => (id === CC ? 'claude' : ''),
      engine: () => null,
    }),
  }) });
  const registered = [];
  const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
  const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const all = registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '',
    isChatTab: (t) => !!(t && t.input && t.input.chat), sessionOfUri: (u) => (u && u.sid) || '', folders: () => [folder], log: () => {}, env: {}, home: tmp('live-path-home') });
  const cc = registered.find((s) => s.id === 'claude-code');
  try {
    const listed = await cc.listSessions({ folders: [folder] });
    eq((listed.sessions.find((s) => s.sessionId === CC) || {}).live, true, 'a Claude Code row its engine says is live is live in the source\'s listing, through the backend\'s normalisation');

    const entries = [{ id: 'claude-code', source: cc }];
    const shared = tmp('live-path-shared');
    const host = { vscode, registry: { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null },
      trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(), shared: (name) => path.join(shared, name), asksOf: () => 0, open: async () => 'sent', settings: () => ({}) };
    const list = L.createSessionList(host, { since: 1 });
    const stripe = () => ((list.model().sections.find((s) => s.key === 'ungrouped') || { rows: [] }).rows.find((r) => r.id === CC) || {}).stripe;
    control.setTabs([{ label: 'Parser', input: { chat: true, uri: { sid: CC } } }], 0);
    await list.refresh();
    control.setTabs([{ label: 'x', input: {} }], 0);
    control.fireTabs();
    await list.refresh();
    eq(stripe(), 'live', 'its tab closed, the list draws it running with no tab open');

    delete row.live;
    const before = lists;
    for (const fn of [...changes]) fn({ sessionId: CC });
    const closed = await until(() => stripe() === 'closed');
    eq([!!closed, lists > before], [true, true], 'once its engine stops its program and says so for that conversation alone, the list reads it again on its own and draws it closed');
    list.dispose();
  } finally {
    all.dispose();
  }
};
