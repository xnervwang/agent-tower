// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's rows of the Claude Code and Codex sources (src/host/engine-source.js listSessions): a conversation
 * of another project whose page is in this window is listed with that project's name (`project`), so that a tab open
 * here is in this window's list; once its page is gone it is not listed.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

for (const [engine, id] of [['claude', 'claude-code'], ['codex', 'codex']]) {
  test(`${engine}: a conversation of another project open here is listed with its project's name`, async (t) => {
    const { registerAll } = require('../../src/host/engine-source');
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'na-other-project-'));
    t.after(() => fs.rmSync(home, { recursive: true, force: true }));
    const OWN = 'c1a0d000-1111-4222-8333-4444aaaa0051', OTHER = 'c1a0d000-1111-4222-8333-4444aaaa0052';
    const rows = [{ id: OWN, engine, title: 'Own', cwd: '/w', createdAt: 10, lastActiveAt: 20 }];
    const backend = { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => engine, engine: () => null, engines: () => [], canFork: () => false };
    let shown = [{ sessionId: OTHER, title: 'Review the parser', cwd: '/elsewhere/tools', lastActiveAt: 1000, state: 'idle', named: true }];
    const manager = { has: (x) => shown.some((s) => s.sessionId === x), snapshot: (x) => shown.find((s) => s.sessionId === x) || null, get: () => null,
      list: () => shown.slice(), panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
    const plain = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, all: [], onDidChangeTabs: () => ({ dispose() {} }) } } };
    const regs = [];
    const all = registerAll({ vscode: plain, core: { registerSource: (s) => { regs.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
      open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], log: () => {}, env: {}, home });
    t.after(() => all.dispose());
    const source = regs.find((s) => s.id === id);
    const listed = (await source.listSessions({ folders: ['/w'] })).sessions;
    assert.deepStrictEqual(listed.map((r) => [r.sessionId, r.title, r.cwd, r.project || '']).sort(),
      [[OWN, 'Own', '/w', ''], [OTHER, 'Review the parser', '/elsewhere/tools', 'tools']], 'the one in /elsewhere/tools is listed with the project name tools');
    shown = [];
    assert.deepStrictEqual((await source.listSessions({ folders: ['/w'] })).sessions.map((r) => r.sessionId), [OWN], 'with no page here it is not listed');
  });
}
