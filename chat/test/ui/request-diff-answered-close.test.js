// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request's diff opened by itself in a group other than the conversation's, with its group made the
 * active one (src/ui/chat-panel.js keepDiffAhead()), and is answered at once from its title bar: its tab closes, the
 * conversation becomes active again, and VS Code may report that before its tab list drops the closed tab. The diff is
 * not opened again then, because it would come back without the answers in its title bar; it is made active again
 * only while its request is still waiting there.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel, answerFromDiff } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const turnOver = () => new Promise((r) => setImmediate(r));
const until = async (done) => {
  for (let i = 0; i < 300 && !done(); i++) await turnOver();
  return done();
};
class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }

/* Two groups: the conversation's tab in the first, a file in the second. _workbench.diff and vscode.diff open a diff's
   tab at the front of the group in the column they are given; _workbench.diff with activation 1 also makes that group
   active. */
function area(vscode, panel) {
  const groups = [];
  let current = null;
  const group = () => { const g = { viewColumn: groups.length + 1, tabs: [], activeTab: null, get isActive() { return g === current; } }; groups.push(g); return g; };
  const chat = group();
  const chatTab = { label: 'Claude Code', group: chat, input: new TabInputCustom(Uri.from({ scheme: 'agenttowerchat-session', path: '/c7a1' }), 'agentTower.chat.chat') };
  chat.tabs.push(chatTab);
  chat.activeTab = chatTab;
  const other = group();
  const file = { label: 'notes.txt', group: other, input: new TabInputText(Uri.file('/w/notes.txt')) };
  other.tabs.push(file);
  other.activeTab = file;
  current = chat;
  Object.assign(vscode, { TabInputText, TabInputTextDiff, TabInputCustom });
  vscode.ViewColumn = { Active: -1, Beside: -2, One: 1 };
  const diffTabs = () => groups.flatMap((g) => g.tabs).filter((t) => t.input instanceof TabInputTextDiff);
  const place = (left, right, title, column) => {
    const g = groups.find((x) => x.viewColumn === column) || current;
    let tab = g.tabs.find((t) => t.input instanceof TabInputTextDiff && t.input.modified.toString() === right.toString());
    if (!tab) { tab = { label: title, input: new TabInputTextDiff(left, right), group: g, get isActive() { return g.activeTab === tab; } }; g.tabs.push(tab); }
    g.activeTab = tab;
    return g;
  };
  /* Closing a diff's tab: the conversation's group becomes active and its page reports that first; only then is the
     tab removed from its group. */
  const close = async (tabs) => {
    current = chat;
    panel.show();
    for (const t of [].concat(tabs)) {
      const g = t.group;
      g.tabs = g.tabs.filter((x) => x !== t);
      if (g.activeTab === t) g.activeTab = g.tabs[g.tabs.length - 1] || null;
    }
    return true;
  };
  vscode.window.tabGroups = { get all() { return groups; }, get activeTabGroup() { return current; }, close };
  const calls = [];
  const run = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (...args) => {
    const [id, left, right, title, opts] = args;
    if (id === 'vscode.getEditorLayout') return { orientation: 0, groups: groups.map(() => ({ size: 1 })) };
    if (id === 'vscode.diff') {
      calls.push(id);
      await turnOver();
      const g = place(left, right, title, opts.viewColumn);
      if (!opts.preserveFocus || g !== current) current = g;
    }
    if (id === '_workbench.diff') {
      calls.push(id);
      await turnOver();
      const [column, o] = opts;
      const g = place(left, right, title, column >= 0 ? column + 1 : column);
      if (o.activation === 1) current = g;
    }
    return run(...args);
  };
  Object.defineProperty(panel, 'viewColumn', { configurable: true, get: () => chat.viewColumn });
  Object.defineProperty(panel, 'active', { configurable: true, get: () => current === chat && chat.activeTab === chatTab });
  return { calls, diffTabs, close, inFront: () => current !== chat };
}

test('a request answered right away from its diff\'s title bar: the diff\'s tab closes and is not opened again', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const ui = area(vscode, panel);
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const answers = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: (...a) => { answers.push(a); return true; } });
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 'turn-1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r9q2', request: { kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: '/w/beta.txt',
      diff: { path: '/w/beta.txt', before: 'version = 1\n', after: 'version = 2\n' } } });
    assert.ok(await until(() => ui.diffTabs().length === 1 && ui.inFront()), 'the diff opens by itself and its group becomes the active one');
    assert.deepEqual(ui.calls, ['_workbench.diff']);
    const right = ui.diffTabs()[0].input.modified;
    /* Accept Proposed Changes in the diff's title bar the way chat/index.js answerDiff() does: send the answer, then
       close the tab. */
    assert.equal(answerFromDiff(right, 'allowOnce'), true);
    await ui.close(ui.diffTabs());
    for (let i = 0; i < 10; i++) await turnOver();
    assert.deepEqual(answers.map((a) => a.slice(0, 2)), [['r9q2', 'allowOnce']], 'the answer reaches the conversation');
    assert.deepEqual([ui.calls, ui.diffTabs().length], [['_workbench.diff'], 0], 'the diff is not opened again');
  } finally { chat.dispose(); }
});
