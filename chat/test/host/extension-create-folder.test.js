// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: a source's create with `folder`, as Agent Tower asks for
 * the conversation a supervisor opens in a new worktree (src/supervisors/window.js createArgs), starts the conversation
 * in that folder rather than the window's; one without starts in the window's folder, as before. The OpenCode source
 * (chat/src/host/session-source.js) and the engine sources (chat/src/host/engine-source.js) both pass it on.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-ext-create-folder-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => Promise.resolve(extension.deactivate()).then(() => fs.rmSync(HOME, { recursive: true, force: true })));

const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
};
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
const fakeDb = () => JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8'));
const until = async (fn, ms = 20000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test("a source's create with a folder starts the conversation in that folder", async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const workspace = fs.mkdtempSync(path.join(HOME, 'ws-'));
  const tree = fs.mkdtempSync(path.join(HOME, 'tree-'));
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(workspace), name: 'ws', index: 0 }];
  control.state.handlers['vscode.openWith'] = () => true;
  const api = extension.activate(context, { core });
  await api.test.registered;
  const opencode = await until(() => core.sources.find((s) => /^opencode/.test(s.id)));
  assert.ok(opencode, 'the OpenCode source is registered');
  const cwdOf = (id) => (fakeDb().sessions[id] || {}).cwd;
  const inTree = (await opencode.runSessionAction('create', [], { where: 'tab', unshown: true, folder: tree })).results[0];
  const inWindow = (await opencode.runSessionAction('create', [], { where: 'tab', unshown: true })).results[0];
  assert.deepStrictEqual([inTree.outcome, cwdOf(inTree.sessionId), inWindow.outcome, cwdOf(inWindow.sessionId)], ['done', tree, 'done', workspace],
    'the OpenCode source starts one in the folder given, and one without in the window\'s');
  const relative = (await opencode.runSessionAction('create', [], { where: 'tab', unshown: true, folder: 'relative/path' })).results[0];
  assert.deepStrictEqual([relative.outcome, cwdOf(relative.sessionId)], ['done', workspace], 'a folder that is not absolute is not taken');
});

for (const engine of ['claude', 'codex']) {
  test(`${engine}: the source's create passes a folder it is given on to the window's create`, async () => {
    const { createEngineSource, AGENTS } = require('../../src/host/engine-source');
    const asked = [];
    const agent = AGENTS.find((a) => a.engine === engine);
    const manager = { has: () => false, get: () => null, snapshot: () => null, list: () => [], panelOf: () => null, onDidChange: () => ({ dispose() {} }) };
    const { source } = createEngineSource(agent, { vscode, manager, restored: () => false,
      backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
      create: async (e, where, how) => { asked.push([e, where, how]); return `${engine}-new`; },
      open: async () => true, isChatTab: () => false, sessionOfUri: () => '', folders: () => [], log: () => {} });
    const tree = path.join(os.tmpdir(), 'tree');
    const made = await source.runSessionAction('create', [], { where: 'tab', unshown: true, folder: tree });
    const plain = await source.runSessionAction('create', [], { where: 'tab', unshown: true, folder: 'relative' });
    assert.deepStrictEqual([made.results[0].outcome, plain.results[0].outcome, asked.map(([e, w, h]) => [e, w, h && h.folder])],
      ['done', 'done', [[engine, 'tab', tree], [engine, 'tab', undefined]]], 'an absolute folder goes to the window\'s create, one that is not is left out');
  });
}
