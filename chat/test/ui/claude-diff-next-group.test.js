// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the editor group a Claude Code request's diff opens in, against a stand-in for VS Code's editor groups:
 * one that has a tab already opens there; one with none opens in the group Claude Code's panel picks
 * (chat/src/host/diff-group.js), so that once a diff's title bar has answered, the next one opens in that diff's group,
 * the active one, rather than beside it in a third group. The conversation's own group is never picked; with no other
 * group, a diff opens beside the conversation. Each opens as a tab of its own, not a preview one, which the next diff
 * opened in its group would take the place of, as Claude Code's panel opens its diffs. An OpenCode page's diffs open
 * the same way. The panel's timers are replaced, so nothing here waits on the clock. Ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel, DIFF_SCHEME, answerFromDiff } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { asDiff } = require('./workbench-diff');

const ROOT = path.join(__dirname, '..', '..');
const turnOver = () => new Promise((r) => setImmediate(r));
const until = async (done) => { for (let i = 0; i < 200 && !done(); i++) await turnOver(); return done(); };

/*
 * VS Code's editor groups as far as the diffs use them: vscode.diff opens its tab once the call has returned to the
 * event loop, in the group of `viewColumn`, Beside being the one right of the active group (a new one at the end), and
 * makes that group the active one unless it preserves the focus and is not asked to (_workbench.diff, read as
 * vscode.diff by workbench-diff.js), as the focusNthEditorGroup commands do. A preview tab
 * takes the place of the group's preview tab, if it has one. A tab closed leaves the group's last tab in front; a group
 * left with no tab closes. The first group holds the conversation's tab, in front while that group is the active one
 * (`chatInFront()`); the window's layout has every group.
 */
function withGroups(vscode) {
  class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
  class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
  const groups = [];
  let active = null;
  const group = () => {
    const g = { viewColumn: groups.length + 1, tabs: [], activeTab: null, get isActive() { return g === active; } };
    groups.push(g);
    return g;
  };
  active = group();
  const chatTab = { label: 'Claude Code', input: new TabInputCustom(Uri.from({ scheme: 'agenttowerchat-session', path: '/n5c0' }), 'agentTower.chat.chat'), group: active };
  active.activeTab = chatTab;
  active.tabs.push(chatTab);
  const NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
  vscode.TabInputTextDiff = TabInputTextDiff;
  vscode.TabInputCustom = TabInputCustom;
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  vscode.window.tabGroups = {
    get all() { return groups; },
    get activeTabGroup() { return active; },
    close: async (tabs) => {
      for (const t of [].concat(tabs)) {
        const g = t.group;
        const at = g.tabs.indexOf(t);
        if (at < 0) continue;
        g.tabs.splice(at, 1);
        if (g.activeTab === t) g.activeTab = g.tabs[g.tabs.length - 1] || null;
        if (!g.tabs.length && groups.length > 1) {
          groups.splice(groups.indexOf(g), 1);
          groups.forEach((x, i) => { x.viewColumn = i + 1; });
          if (active === g) active = groups[0];
        }
      }
      return true;
    },
  };
  const diffCalls = [];
  const run = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (...args) => {
    const [id, left, right, title, opts = {}] = asDiff(args);
    if (id === 'vscode.getEditorLayout') return { orientation: 0, groups: groups.map(() => ({ size: 1 })) };
    const focus = /^workbench\.action\.focus(\w+)EditorGroup$/.exec(id);
    if (focus && groups[NAMES.indexOf(focus[1])]) active = groups[NAMES.indexOf(focus[1])];
    if (id === 'vscode.diff') {
      diffCalls.push({ request: right.path.split('/')[1], column: opts.viewColumn, preview: opts.preview });
      await turnOver();
      const column = opts.viewColumn === vscode.ViewColumn.Beside ? active.viewColumn + 1 : opts.viewColumn || active.viewColumn;
      const g = groups.find((x) => x.viewColumn === column) || group();
      let tab = g.tabs.find((t) => t.input instanceof TabInputTextDiff && t.input.modified.toString() === right.toString());
      if (!tab) {
        const preview = opts.preview ? g.tabs.find((t) => t.isPreview) : null;
        if (preview) g.tabs.splice(g.tabs.indexOf(preview), 1);
        tab = { label: title, input: new TabInputTextDiff(left, right), group: g, isPreview: !!opts.preview };
        g.tabs.push(tab);
      }
      g.activeTab = tab;
      if (!opts.preserveFocus || opts.activates) active = g;
    }
    return run(...args);
  };
  const focusGroup = (n) => vscode.commands.executeCommand(`workbench.action.focus${NAMES[n - 1]}EditorGroup`);
  /* Each group's diffs by request, the one in front first. */
  const layout = () => groups.map((g) => g.tabs.filter((t) => t.input instanceof TabInputTextDiff)
    .sort((a, b) => (b === g.activeTab) - (a === g.activeTab)).map((t) => t.input.modified.path.split('/')[1]));
  const chatInFront = () => chatTab.group === active && active.activeTab === chatTab;
  return { groups, diffCalls, focusGroup, layout, TabInputTextDiff, chatInFront };
}

/* Timers the panel sets, run when the test says so. */
function fakeTimers() {
  const list = [];
  return {
    setTimer: (fn, ms) => { const t = { fn, ms, done: false }; list.push(t); return t; },
    clearTimer: (t) => { if (t) t.done = true; },
    run() { for (const t of list.filter((x) => !x.done)) { t.done = true; t.fn(); } },
  };
}

const edit = (file) => ({ kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: file, diff: { path: file, before: 'version = 1\n', after: 'version = 2\n' } });
const rightOf = (requestId, file) => Uri.from({ scheme: DIFF_SCHEME, path: `/${requestId}/after/${path.basename(file)}` });

function open({ column = 1, engine = 'claude' } = {}) {
  const vscode = createFakeVscode();
  const ui = withGroups(vscode);
  const panel = createFakePanel();
  if (column) panel.viewColumn = column;
  Object.defineProperty(panel, 'active', { get: () => !!column && ui.chatInFront() });
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const timers = fakeTimers();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [],
    respond: () => true, setTimer: timers.setTimer, clearTimer: timers.clearTimer });
  panel.fromPage({ type: 'ready' });
  conversation.emit({ type: 'turnStart', turnId: 'turn-1', at: 1 });
  const ask = (requestId, file) => conversation.emit({ type: 'permission', requestId, request: edit(file) });
  return { vscode, ui, panel, conversation, chat, timers, ask };
}

test("once a request is answered in its diff's title bar, the next one's diff opens in the group the other diffs are in, not in a third", async () => {
  const c = open();
  try {
    c.ask('n5a1', '/w/alpha.txt');
    c.ask('n5a2', '/w/beta.txt');
    c.ask('n5a3', '/w/gamma.txt');
    assert.ok(await until(() => c.ui.layout()[1] && c.ui.layout()[1].length === 1), "the first request's diff opens");
    assert.deepEqual(c.ui.layout(), [[], ['n5a1']], 'beside the conversation');
    /* View diff on the third one's card, from the conversation's group. */
    await c.ui.focusGroup(1);
    c.panel.fromPage({ type: 'viewDiff', requestId: 'n5a3' });
    assert.ok(await until(() => c.ui.layout()[1].length === 2));
    assert.deepEqual(c.ui.layout(), [[], ['n5a3', 'n5a1']], 'in the group of the first one');
    /* Accept in the first one's title bar: its group is the active one. */
    await c.ui.focusGroup(2);
    assert.equal(answerFromDiff(rightOf('n5a1', '/w/alpha.txt'), 'allowOnce'), true);
    c.conversation.emit({ type: 'permissionSettled', requestId: 'n5a1', decision: 'allowOnce' });
    assert.ok(await until(() => !c.ui.layout()[1].includes('n5a1')), 'its tab closes');
    c.timers.run();
    assert.ok(await until(() => c.ui.diffCalls.some((d) => d.request === 'n5a2')), "the next request's diff opens by itself");
    await until(() => c.ui.layout().flat().includes('n5a2'));
    assert.equal(c.ui.diffCalls.find((d) => d.request === 'n5a2').column, undefined, 'it is asked for in the active group, the one the other diff is in');
    assert.deepEqual(c.ui.layout(), [[], ['n5a2', 'n5a3']], 'and opens there: no third group');
    assert.ok(c.ui.diffCalls.every((d) => d.preview === false), 'each a tab of its own, so that one opened beside another in its group does not take its place');
  } finally { c.chat.dispose(); }
});

test('with no other diff open, a diff opens beside the conversation; a group holding one only behind other tabs is used still', async () => {
  const c = open();
  try {
    c.ask('n5b1', '/w/one.txt');
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    assert.equal(c.ui.diffCalls[0].column, c.vscode.ViewColumn.Beside, 'beside the conversation');
    await until(() => c.ui.layout().length === 2);
    /* A file put in front of that diff in its group. */
    const g = c.ui.groups[1];
    g.activeTab = { label: 'notes.md', input: { uri: Uri.file('/w/notes.md') }, group: g };
    g.tabs.push(g.activeTab);
    c.ask('n5b2', '/w/two.txt');
    c.panel.fromPage({ type: 'viewDiff', requestId: 'n5b2' });
    assert.ok(await until(() => c.ui.diffCalls.some((d) => d.request === 'n5b2')));
    assert.equal(c.ui.diffCalls.find((d) => d.request === 'n5b2').column, 2, 'the group that holds the diff');
  } finally { c.chat.dispose(); }
});

test("the conversation's own group is not used, though a diff is in it; a group with a diff in front comes before one with it behind", async () => {
  const c = open();
  try {
    const own = c.ui.groups[0];
    own.tabs.push({ label: 'x.txt · Claude Code', input: new c.ui.TabInputTextDiff(Uri.from({ scheme: DIFF_SCHEME, path: '/n5x0/before/x.txt' }), Uri.from({ scheme: DIFF_SCHEME, path: '/n5x0/after/x.txt' })), group: own });
    c.ask('n5c1', '/w/one.txt');
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    assert.equal(c.ui.diffCalls[0].column, c.vscode.ViewColumn.Beside, "not in the conversation's group");
  } finally { c.chat.dispose(); }
  const d = open();
  try {
    /* Groups 2 and 3, a diff behind a file in 2 and one in front in 3. */
    const diffTab = (g, id) => ({ label: `${id} · Claude Code`, input: new d.ui.TabInputTextDiff(Uri.from({ scheme: DIFF_SCHEME, path: `/${id}/before/f.txt` }), Uri.from({ scheme: DIFF_SCHEME, path: `/${id}/after/f.txt` })), group: g });
    for (const n of [2, 3]) d.ui.groups.push({ viewColumn: n, tabs: [], activeTab: null, isActive: false });
    const [, two, three] = d.ui.groups;
    two.tabs.push(diffTab(two, 'n5d0'));
    two.activeTab = { label: 'main.c', input: { uri: Uri.file('/w/main.c') }, group: two };
    two.tabs.push(two.activeTab);
    three.activeTab = diffTab(three, 'n5d9');
    three.tabs.push(three.activeTab);
    d.ask('n5d1', '/w/one.txt');
    assert.ok(await until(() => d.ui.diffCalls.length === 1));
    assert.equal(d.ui.diffCalls[0].column, 2, 'the leftmost group with an editor in front: one with a diff in front does not come first');
  } finally { d.chat.dispose(); }
});

test("a conversation in the side bar, which is in no editor group, opens its diffs in the active group, as Claude Code's panel opens them", async () => {
  const c = open({ column: 0 });
  try {
    c.ask('n5e1', '/w/one.txt');
    c.ask('n5e2', '/w/two.txt');
    assert.ok(await until(() => c.ui.layout()[0].length === 1));
    c.panel.fromPage({ type: 'viewDiff', requestId: 'n5e2' });
    assert.ok(await until(() => c.ui.diffCalls.some((d) => d.request === 'n5e2')));
    assert.deepEqual(c.ui.diffCalls.map((d) => d.column), [undefined, undefined]);
    await until(() => c.ui.layout()[0].length === 2);
    assert.deepEqual(c.ui.layout(), [['n5e2', 'n5e1']], 'no group is added');
  } finally { c.chat.dispose(); }
});

test("an OpenCode request's diff opens the same way: in the group picked, a tab of its own", async () => {
  const c = open({ engine: 'opencode' });
  try {
    c.ask('n5f1', '/w/one.txt');
    c.ask('n5f2', '/w/two.txt');
    c.panel.fromPage({ type: 'viewDiff', requestId: 'n5f1' });
    assert.ok(await until(() => c.ui.layout().length === 2));
    await c.ui.focusGroup(1);
    c.panel.fromPage({ type: 'viewDiff', requestId: 'n5f2' });
    assert.ok(await until(() => c.ui.diffCalls.length === 2));
    assert.deepEqual(c.ui.diffCalls.map((d) => [d.column, d.preview]), [[c.vscode.ViewColumn.Beside, false], [2, false]],
      'beside the conversation alone, then in the group of the other diff');
  } finally { c.chat.dispose(); }
});
