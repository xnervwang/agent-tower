// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The group the Codex Settings tab opens in (src/host/codex-settings-panel.js): Codex's own panel opens its settings
 * in the group of the page that asked for them, so a conversation's tab whose group is locked gets them in that same
 * group, the whole width of it, rather than in a new narrow group beside it. The stand-in createWebviewPanel picks a
 * group as VS Code does: the active one for ViewColumn.Active unless it is locked, then a new group to its side; the
 * group of that number for a number, locked or not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('../host/fake-vscode');
const { createCodexSettings } = require('../../src/host/codex-settings-panel');

/* Two groups, a file in the first, conversation `front`'s chat tab in front of the second, which is active and
   `locked` or not. Returns the host's tab and what it asked createWebviewPanel for. */
function setup({ locked, front = 'cx-a' }) {
  const { vscode, control } = fake.create();
  const groups = control.groups;
  groups.length = 0;
  const tabIn = (g, t) => ({ ...t, isActive: true, group: g });
  const g1 = { viewColumn: 1, tabs: [], activeTab: null, isActive: false, locked: false };
  g1.activeTab = tabIn(g1, control.fileTab('/w/a.js'));
  g1.tabs = [g1.activeTab];
  const g2 = { viewColumn: 2, tabs: [], activeTab: null, isActive: true, locked };
  g2.activeTab = tabIn(g2, control.chatTab(front, vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${front}/Fix the parser` })));
  g2.tabs = [g2.activeTab];
  groups.push(g1, g2);
  const asked = [];
  const made = [];
  vscode.window.createWebviewPanel = (viewType, title, column) => {
    asked.push(column);
    const active = groups.find((g) => g.isActive);
    let group = null;
    if (column === vscode.ViewColumn.Active) {
      group = active;
      if (group.locked) {
        group = { viewColumn: groups.length + 1, tabs: [], activeTab: null, isActive: false, locked: false };
        groups.push(group);
      }
    } else group = groups.find((g) => g.viewColumn === column);
    for (const g of groups) g.isActive = g === group;
    const p = {
      viewType, title, viewColumn: group.viewColumn, revealed: [],
      webview: { html: '', postMessage: async () => true, onDidReceiveMessage: () => ({ dispose() {} }), asWebviewUri: (u) => u, cspSource: 'x' },
      onDidDispose: () => ({ dispose() {} }), reveal(col) { p.revealed.push(col); }, dispose() {},
    };
    made.push(p);
    return p;
  };
  const s = createCodexSettings({ vscode, extensionUri: vscode.Uri.file('/x'), engine: () => null, channels: () => [], conversation: () => null, folder: () => '/w',
    openConfig: async () => {} });
  return { vscode, s, asked, made, groups };
}

test('asked for from a conversation whose group is locked, the tab opens in that group, not in a new one beside it', () => {
  const t = setup({ locked: true });
  const panel = t.s.open({ sessionId: 'cx-a' });
  assert.equal(panel.viewColumn, 2, 'in the conversation\'s group');
  assert.equal(t.groups.length, 2, 'no new group');
  assert.deepEqual(t.asked, [2], 'by that group\'s number');
});

test('with the conversation\'s group not locked, the tab opens in it as before', () => {
  const t = setup({ locked: false });
  const panel = t.s.open({ sessionId: 'cx-a', section: 'hooks' });
  assert.equal(panel.viewColumn, 2);
  assert.equal(t.groups.length, 2);
});

test('opened again, the tab comes to the front where it is, and is not made again', () => {
  const t = setup({ locked: true });
  t.s.open({ sessionId: 'cx-a' });
  t.s.open({ sessionId: 'cx-a', section: 'plugins' });
  assert.equal(t.made.length, 1);
  assert.deepEqual(t.made[0].revealed, [undefined], 'revealed in its own group');
});

test('for another conversation than the chat tab in front, or for none, the tab opens in the active group as VS Code places it', () => {
  for (const o of [{ sessionId: 'cx-b' }, { channel: 'Work' }, {}]) {
    const t = setup({ locked: true });
    t.s.open(o);
    assert.deepEqual(t.asked, [t.vscode.ViewColumn.Active], JSON.stringify(o));
  }
  const t = setup({ locked: false });
  t.s.open({});
  assert.equal(t.made[0].viewColumn, 2, 'the active group, not locked');
});
