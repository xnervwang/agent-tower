// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: the icon chat/index.js gives a chat tab (iconFor, as
 * src/host/chat-editor.js asks for it) when this window's router has not listed the conversation, as for the restored tab
 * of one the Agent Tower background process still has right after a reload, is that of the agent the snapshot names, the
 * one the tab's failure named; with no agent named, or one not known, there is none. For a conversation the router has,
 * the icon is that of the router's agent, whatever the snapshot names.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-held-icon-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* The chat tabs' provider extension.js makes, whose iconFor is chat/index.js's: the one VS Code is given is the
   Restricted Mode gate in front of it (src/host/trust-gate.js). */
const editors = require('../../src/host/chat-editor');
const made = [];
editors.ChatEditorProvider = class extends editors.ChatEditorProvider { constructor(deps) { super(deps); made.push(this); } };
const extension = require('../../index');
test.after(() => extension.deactivate());

const core = {
  version: '1.27.0',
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
/* An id the router has not seen. */
const UNLISTED = 'ses_0a1b2c3d4e5f6a7b';
/* The name of the light file of `icon` ({ light, dark } Uris), '' for none. */
const fileOf = (icon) => (icon && icon.light ? path.basename(icon.light.fsPath) : '');

test("a chat tab's icon for a conversation this window's router has not listed is that of the agent its snapshot names", async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  await api.test.registered;
  assert.strictEqual(made.length, 1, 'one chat tab provider');
  const { iconFor } = made[0].deps;
  assert.strictEqual(typeof iconFor, 'function');

  assert.match(fileOf(iconFor('working', { sessionId: UNLISTED, engine: 'claude' })), /^claude-tab-working-light-/, "a turn: Claude Code's icon with the green dot");
  assert.match(fileOf(iconFor('background', { sessionId: UNLISTED, engine: 'codex' })), /^codex-tab-background-light-/, "work in the background: Codex's with the green ring");
  assert.match(fileOf(iconFor('waiting', { sessionId: UNLISTED, engine: 'opencode' })), /^tab-waiting-light-/, "OpenCode's, whose files have no agent's name before them");
  assert.match(fileOf(iconFor('stopped', { sessionId: UNLISTED, engine: 'antigravity' })), /^antigravity-tab-stopped-light-/);
  assert.match(fileOf(iconFor('stopped', { sessionId: UNLISTED, engine: 'codex', running: false })), /^codex-tab-closed-light-/,
    'a tab whose conversation does not run, as one whose resume failed: the framed icon');
  assert.match(fileOf(iconFor('waiting', { sessionId: UNLISTED, engine: 'claude', running: false })), /^claude-tab-closedWaiting-light-/, 'framed, with the dot it has');
  assert.strictEqual(iconFor('working', { sessionId: UNLISTED }), undefined, 'no agent named: no icon');
  assert.strictEqual(iconFor('working', { sessionId: UNLISTED, engine: '' }), undefined);
  assert.strictEqual(iconFor('working', { sessionId: UNLISTED, engine: 'nosuch' }), undefined, 'an agent not known: no icon');

  const source = core.sources[0];
  control.state.handlers['vscode.openWith'] = () => true;
  const id = (await source.runSessionAction('create', [], { where: 'tab' })).results[0].sessionId;
  assert.ok(id, 'a conversation of the fake backend');
  assert.match(fileOf(iconFor('working', { sessionId: id, engine: 'claude' })), /^tab-working-light-/, "one the router has: its agent's icon (the fake backend's are OpenCode's), not the snapshot's");
});
