// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: the folder a new conversation is started in. With a
 * folder open, every agent's starts there; with none, an OpenCode or Claude Code conversation starts in the home folder
 * and a Codex one is given no folder, which the Codex engine makes a conversation of that refuses each message, as
 * Codex's own page does (src/engines/codex/no-folder.js): the window says nothing of a folder as it starts it.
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
const { newFolder } = require('../../src/host/new-folder');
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

test('with no folder open a new Codex conversation is not refused as it starts, and the others start in the home folder', async () => {
  extension.activate(context);
  vscode.workspace.workspaceFolders = undefined;
  /* Only OpenCode is the fake backend here: Codex is its engine, with no codex program on PATH, so the new Codex
     conversation fails for want of codex, as one with a folder would; nothing says a folder is missing before it. */
  const from = control.state.said.length;
  assert.strictEqual(await control.state.handlers['agentTower.chat.newCodexConversation'](), false);
  const said = control.state.said.slice(from);
  assert.ok(said.length > 0 && said.every((e) => !/Unable to send message|open a folder/i.test(`${e.message} ${(e.options && e.options.detail) || ''}`)),
    JSON.stringify(said.map((e) => e.message)));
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
