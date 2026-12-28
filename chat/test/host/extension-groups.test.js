// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a new chat tab goes among the window's editor groups (agentTower.chat.lockEditorGroups, chat/src/host/chat-group.js
 * placeChat): on, as by default, a group of its own beside the file, which is locked once the tab is in it, and later the
 * group that holds chat tabs, even once a file is among them; off, the first group, with nothing locked.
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

test('lockEditorGroups: off, a new conversation opens in the first group; on, as by default, beside the file, in a group then locked', async () => {
  extension.activate(context);
  control.setTabs([{ label: 'a.txt', input: new vscode.TabInputText(vscode.Uri.file('/w/a.txt')) }]);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => {
    opened.push(opts.viewColumn);
    /* As VS Code does: the tab goes into the group named, or into a new one to the right for Beside, which is then active. */
    let g = control.groups.find((x) => x.viewColumn === opts.viewColumn);
    if (opts.viewColumn === vscode.ViewColumn.Beside) { g = { viewColumn: control.groups.length + 1, tabs: [], activeTab: null, isActive: false }; control.groups.push(g); }
    if (!g) return;
    for (const x of control.groups) x.isActive = x === g;
    g.tabs.push({ label: 'chat', input: new vscode.TabInputCustom(uri, viewType), isActive: true, group: g });
    g.activeTab = g.tabs[g.tabs.length - 1];
  };
  const locks = () => control.state.commands.filter(([c]) => c === 'workbench.action.lockEditorGroup').length;
  control.setConfig('agentTower.chat.lockEditorGroups', false);
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [1, 0], 'off: into the first group, beside the file, and no lock');
  control.groups[0].tabs = control.groups[0].tabs.filter((t) => !(t.input instanceof vscode.TabInputCustom));
  control.setConfig('agentTower.chat.lockEditorGroups', undefined);
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [vscode.ViewColumn.Beside, 1], 'on by default: a new group beside the file, locked');
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [2, 2], 'the next one joins that group of chats, locked again, which leaves a locked group locked');
  control.groups[1].tabs.push({ label: 'b.txt', input: new vscode.TabInputText(vscode.Uri.file('/w/b.txt')), isActive: false, group: control.groups[1] });
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([opened.pop(), locks()], [2, 2], 'with a file among them, the chat tabs\' group still takes it, and is not locked again');
});

test('the new group is locked also when the window\'s tabs show the chat tab only after vscode.openWith resolved', async () => {
  control.groups.splice(1);
  control.groups[0].tabs = [];
  control.setTabs([{ label: 'b.txt', input: new vscode.TabInputText(vscode.Uri.file('/w/b.txt')) }]);
  control.groups[0].isActive = true;
  /* The groups the extension knew of when it locked: VS Code locks its own active group, the new one. */
  const lockedWith = [];
  control.state.handlers['workbench.action.lockEditorGroup'] = () => { lockedWith.push(control.groups.length); };
  /* The editor opens in a new group to the right, and the extension hears of the group and its tab a moment later. */
  const columns = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => {
    columns.push(opts.viewColumn);
    if (opts.viewColumn !== vscode.ViewColumn.Beside) return;
    setTimeout(() => {
      const g = { viewColumn: control.groups.length + 1, tabs: [], activeTab: null, isActive: true };
      for (const x of control.groups) x.isActive = false;
      g.tabs.push({ label: 'chat', input: new vscode.TabInputCustom(uri, viewType), isActive: true, group: g });
      g.activeTab = g.tabs[0];
      control.groups.push(g);
      control.tabsChanged();
    }, 150);
  };
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual([columns[0], lockedWith], [vscode.ViewColumn.Beside, [1]], 'beside the file, and locked before the extension knew of the new group');
  await new Promise((r) => setTimeout(r, 300));
});
