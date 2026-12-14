// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a new chat tab goes among the window's editor groups (agentTower.chat.lockEditorGroups, chat/src/host/chat-group.js
 * placeChat): off, the first group, as before the setting; on, a group of its own beside the file, which is locked once
 * the tab is in it.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-groups-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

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

test('lockEditorGroups: off, a new conversation opens in the first group; on, beside the file, in a group then locked', async () => {
  extension.activate(context);
  control.setTabs([{ label: 'a.txt', input: new vscode.TabInputText(vscode.Uri.file('/w/a.txt')) }]);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => {
    opened.push(opts.viewColumn);
    if (opts.viewColumn !== vscode.ViewColumn.Beside) return;
    /* As VS Code does: a new group to the right, active, with the tab in it. */
    for (const g of control.groups) g.isActive = false;
    const g = { viewColumn: 2, tabs: [], activeTab: null, isActive: true };
    g.tabs.push({ label: 'chat', input: new vscode.TabInputCustom(uri, viewType), isActive: true, group: g });
    g.activeTab = g.tabs[0];
    control.groups.push(g);
  };
  const locks = () => control.state.commands.filter(([c]) => c === 'workbench.action.lockEditorGroup').length;
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [1, 0], 'off by default: into the first group, beside the file, and no lock');
  control.setConfig('agentTower.chat.lockEditorGroups', true);
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [vscode.ViewColumn.Beside, 1], 'on: a new group beside the file, locked');
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [2, 1], 'the next one joins that group of chats, which is locked already');
});
