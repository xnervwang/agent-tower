// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: the folder a new conversation is started in. With a
 * folder open, every agent's starts there; with none, an OpenCode or Claude Code conversation starts in the home folder
 * and a Codex one is given no folder, which the Codex engine refuses, and the window says so with the words of Codex's
 * own page.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-new-folder-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { newFolder, NO_FOLDER_OK } = require('../../src/host/new-folder');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const records = () => { try { return JSON.parse(fs.readFileSync(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json'), 'utf8')).sessions; } catch (_) { return {}; } };
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'na-new-folder-path-'));

test('with no folder open a new Codex conversation is refused with the words of Codex\'s own page, and the others start in the home folder', async () => {
  extension.activate(context);
  vscode.workspace.workspaceFolders = undefined;
  /* Only OpenCode is the fake backend here: Codex is its engine, with no codex program on PATH. Given no folder, the
     engine refuses before it looks for one; given the home folder, it would look for one and fail for want of it. */
  const from = control.state.said.length;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newCodexConversation'](), false);
  const said = control.state.said.slice(from);
  assert.deepStrictEqual(said.map((e) => [e.kind, e.message, e.options && e.options.detail, e.options && e.options.modal]),
    [['error', 'Unable to send message', 'Please open a folder or workspace to continue', true]]);
  assert.deepStrictEqual(NO_FOLDER_OK, { title: 'OK', isCloseAffordance: true }, 'its one button is OK, which closes it, so no Cancel is added');
  const before = new Set(Object.keys(records()));
  await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
  const id = Object.keys(records()).find((k) => !before.has(k));
  assert.strictEqual(id ? records()[id].cwd : 'none started', os.homedir());
});

test('newFolder: the window\'s first folder on disk for every agent, and with none the home folder except for Codex', () => {
  const folder = (fsPath, scheme = 'file') => ({ uri: { scheme, fsPath } });
  assert.deepStrictEqual(['codex', 'claude', 'opencode'].map((e) => newFolder(e, [folder('/w'), folder('/x')], '/home/u')), ['/w', '/w', '/w']);
  assert.deepStrictEqual(['codex', 'claude', 'opencode'].map((e) => newFolder(e, [], '/home/u')), ['', '/home/u', '/home/u']);
  assert.deepStrictEqual(['codex', 'opencode'].map((e) => newFolder(e, [folder('/remote', 'vscode-remote')], '/home/u')), ['', '/home/u'],
    'a folder not on disk counts as none, as before');
});
