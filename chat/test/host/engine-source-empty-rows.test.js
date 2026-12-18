// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's rows of a Claude Code conversation that has had no message yet (src/host/engine-source.js
 * listSessions): one this window shows is listed as New conversation in its folder, as a tab of it is named; one no
 * page here shows is not listed, whether the engine's list gives it with no time (a copy the conversation host keeps
 * after its tab closed) or does not give it at all, as Claude Code lists only the conversations it has a transcript of.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('a Claude Code conversation with no message is listed as New conversation in its folder while shown here, and not otherwise', async (t) => {
  const { registerAll } = require('../../src/host/engine-source');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-empty-rows-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const SHOWN = 'c1a0d000-1111-4222-8333-4444aaaa0041', CLOSED = 'c1a0d000-1111-4222-8333-4444aaaa0042', KEPT = 'c1a0d000-1111-4222-8333-4444aaaa0043';
  /* The engine's list: none of the three has a transcript; the host's copy of KEPT comes with no time. */
  let engineRows = [{ id: KEPT, engine: 'claude', title: '', cwd: '/w', createdAt: 0, lastActiveAt: 0 }];
  const backend = { listSessions: async () => engineRows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'claude', engine: () => null, engines: () => [], canFork: () => false };
  let shown = [{ sessionId: SHOWN, title: 'New conversation', cwd: '/w', lastActiveAt: 1000, state: 'idle', named: false }];
  const manager = { has: (id) => shown.some((s) => s.sessionId === id), snapshot: (id) => shown.find((s) => s.sessionId === id) || null, get: () => null,
    list: () => shown.slice(), panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
  const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
    window: { tabGroups: { activeTabGroup: { activeTab: null }, all: [], onDidChangeTabs: () => ({ dispose() {} }) } } };
  const regs = [];
  const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home });
  t.after(() => all.dispose());
  const claude = regs.find((s) => s.id === 'claude-code');
  const rows = (await claude.listSessions({ folders: ['/w'] })).sessions;
  assert.deepStrictEqual(rows.map((r) => [r.sessionId, r.title, r.cwd]), [[SHOWN, 'New conversation', '/w']],
    'the one shown here is New conversation in its folder; the host copy with no time and no page here is left out');
  shown = [];
  engineRows = [];
  assert.deepStrictEqual((await claude.listSessions({ folders: ['/w'] })).sessions.map((r) => r.sessionId), [],
    'once no page here shows it, and with no transcript, it is in the list no more');
  assert.ok(!rows.some((r) => r.sessionId === CLOSED), 'one closed before its first message, which no list gives, is not listed');
});
