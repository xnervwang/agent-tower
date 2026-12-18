// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request's diff that opens by itself leaves the focus where it is, as Claude Code's panel opens it
 * (src/host/claude-request-diff.js, wired in src/ui/chat-panel.js openDiff()): what is typed while its card waits goes
 * into the message box. Its group is the active one all the same, where VS Code draws its title bar's Accept and
 * Reject: in front in another group than the conversation's, through _workbench.diff with its group made the active
 * one; failing that command, through vscode.diff with the focus moved to that group. An OpenCode page opens no diff
 * by itself, and its View diff opens through vscode.diff and takes the focus.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const RD = require('../../src/host/claude-request-diff.js');
const { ChatPanel, DIFF_SCHEME } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const turnOver = () => new Promise((r) => setImmediate(r));
const until = async (done) => {
  for (let i = 0; i < 300 && !done(); i++) await turnOver();
  return done();
};
const NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }

/*
 * VS Code's editor area as far as a request's diff uses it, and where the keyboard focus is: 'page' while it is in
 * the conversation's page (in its tab, or in the side bar for `sidebar`), 'editor' once it moved into the editor area.
 * Group 1 holds the conversation's tab unless `sidebar`; `files` more groups each show a file. vscode.diff opens its
 * tab in the group of `viewColumn` (the active group without one), making that group the active one and taking the
 * focus unless it preserves the focus; _workbench.diff takes the group's column less one (-1 the active group) and
 * makes the group the active one with activation 1 alone, the focus kept as it says; a focusNthEditorGroup command
 * makes that group the active one with the focus. `workbench` false: _workbench.diff is unknown. `backWhileOpening`:
 * VS Code gives the conversation's group the active place back once, between _workbench.diff opening the diff and the
 * command returning, so the page's view state changes before the caller learns that the diff opened.
 */
function editorArea(vscode, panel, { sidebar = false, files = 1, workbench = true, backWhileOpening = false } = {}) {
  const groups = [];
  let current = null;
  let focus = 'page';
  const chatTab = { label: 'Claude Code', input: new TabInputCustom(Uri.from({ scheme: 'agenttowerchat-session', path: '/c4e2' }), 'agentTower.chat.chat') };
  const group = () => { const g = { viewColumn: groups.length + 1, tabs: [], activeTab: null, get isActive() { return g === current; } }; groups.push(g); return g; };
  if (!sidebar) { const g = group(); chatTab.group = g; g.tabs.push(chatTab); g.activeTab = chatTab; }
  for (let i = 0; i < files; i++) {
    const g = group();
    const t = { label: `file${i}.txt`, input: new TabInputText(Uri.file(`/w/file${i}.txt`)), group: g };
    g.tabs.push(t);
    g.activeTab = t;
  }
  current = groups[0];
  Object.assign(vscode, { TabInputText, TabInputTextDiff, TabInputCustom });
  vscode.ViewColumn = { Active: -1, Beside: -2, One: 1 };
  vscode.window.tabGroups = { get all() { return groups; }, get activeTabGroup() { return current; }, close: async () => true };
  const calls = [];
  const place = (left, right, title, column, front) => {
    const g = column > 0 ? groups.find((x) => x.viewColumn === column) || group() : current;
    let tab = g.tabs.find((t) => t.input instanceof TabInputTextDiff && t.input.modified.toString() === right.toString());
    if (!tab) { tab = { label: title, input: new TabInputTextDiff(left, right), group: g, get isActive() { return g.activeTab === tab; } }; g.tabs.push(tab); }
    if (front) g.activeTab = tab;
    return g;
  };
  const run = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (...args) => {
    const [id, left, right, title, opts] = args;
    if (id === 'vscode.getEditorLayout') return { orientation: 0, groups: groups.map(() => ({ size: 1 })) };
    const named = /^workbench\.action\.focus(\w+)EditorGroup$/.exec(id);
    if (named && groups[NAMES.indexOf(named[1])]) { current = groups[NAMES.indexOf(named[1])]; focus = 'editor'; }
    if (id === 'vscode.diff') {
      calls.push({ id, opts });
      await turnOver();
      const g = place(left, right, title, opts.viewColumn, !opts.background);
      /* With the focus kept, an editor opened in a numbered group that is not the active one makes it the active one. */
      if (!opts.preserveFocus || (opts.viewColumn > 0 && !opts.background && g !== current)) current = g;
      if (!opts.preserveFocus) focus = 'editor';
    }
    if (id === '_workbench.diff') {
      calls.push({ id, opts });
      if (!workbench) throw new Error("command '_workbench.diff' not found");
      await turnOver();
      const [column, o] = opts;
      const g = place(left, right, title, column >= 0 ? column + 1 : column, !o.inactive);
      if (o.activation === RD.ACTIVATE || !o.preserveFocus) current = g;
      if (!o.preserveFocus) focus = 'editor';
      if (backWhileOpening) { backWhileOpening = false; current = groups[0]; panel.show(); }
    }
    return run(...args);
  };
  if (sidebar) {
    Object.defineProperty(panel, 'viewColumn', { configurable: true, get: () => undefined });
  } else {
    Object.defineProperty(panel, 'viewColumn', { configurable: true, get: () => chatTab.group.viewColumn });
    Object.defineProperty(panel, 'active', { configurable: true, get: () => current === chatTab.group && chatTab.group.activeTab === chatTab });
  }
  /* The group showing the diff whose right side is in request `id`, and whether VS Code draws its title bar's answers:
     it draws editor actions in the active group alone. */
  const diffGroup = (id) => groups.find((g) => g.tabs.some((t) => t.input instanceof TabInputTextDiff && t.input.modified.path.split('/')[1] === id));
  /* VS Code giving the conversation's group the active place back, the focus left in the page, as it may a moment after
     the diff's group took it; the page's view state changes with it. */
  const takeBack = () => { current = groups[0]; panel.show(); };
  return { groups, calls, focus: () => focus, active: () => current, diffGroup, takeBack, answersShown: (id) => !!diffGroup(id) && diffGroup(id) === current };
}

const edit = (file) => ({ kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: file, diff: { path: file, before: 'version = 1\n', after: 'version = 2\n' } });

function open(area, engine = 'claude') {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const ui = editorArea(vscode, panel, area);
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => true });
  panel.fromPage({ type: 'ready' });
  conversation.emit({ type: 'turnStart', turnId: 'turn-1', at: 1 });
  const ask = (requestId, file) => conversation.emit({ type: 'permission', requestId, request: edit(file) });
  return { vscode, ui, panel, conversation, chat, ask };
}

test('_workbench.diff takes the group column less one, -1 for the active group and -2 for beside', () => {
  assert.equal(RD.groupColumn(1), 0);
  assert.equal(RD.groupColumn(3), 2);
  assert.equal(RD.groupColumn(-1), -1);
  assert.equal(RD.groupColumn(-2), -2);
  assert.equal(RD.groupColumn(undefined), -1);
  assert.deepEqual(RD.workbenchArgs({ preview: false, override: true, viewColumn: 2 }, true),
    [1, { pinned: true, override: 'default', preserveFocus: true, inactive: false, activation: RD.ACTIVATE }]);
  assert.deepEqual(RD.workbenchArgs({ preview: true, background: true }, false),
    [-1, { pinned: false, preserveFocus: true, inactive: true, activation: RD.PRESERVE }]);
  assert.equal(RD.ACTIVATE, 1);
  assert.equal(RD.PRESERVE, 3);
});

test('openActive opens through _workbench.diff, and through vscode.diff with the focus kept once that command fails', async () => {
  const seen = [];
  const vscode = { commands: { executeCommand: async (...a) => { seen.push(a); if (a[0] === '_workbench.diff' && seen.length === 1) throw new Error('not found'); } } };
  const l = Uri.from({ scheme: DIFF_SCHEME, path: '/r/before/a.txt' });
  const r = Uri.from({ scheme: DIFF_SCHEME, path: '/r/after/a.txt' });
  assert.equal(await RD.openActive(vscode, l, r, 'a.txt', { preview: false, override: true, preserveFocus: true, viewColumn: 2 }), false);
  assert.deepEqual(seen.map((a) => a[0]), ['_workbench.diff', 'vscode.diff']);
  assert.equal(seen[1][4].preserveFocus, true);
  assert.equal(seen[1][4].viewColumn, 2);
  assert.equal(await RD.openActive(vscode, l, r, 'a.txt', { preview: false, override: true, preserveFocus: true, viewColumn: 2 }), true);
  assert.deepEqual(seen[2].slice(0, 4), ['_workbench.diff', l, r, 'a.txt']);
  assert.deepEqual(seen[2][4], [1, { pinned: true, override: 'default', preserveFocus: true, inactive: false, activation: RD.ACTIVATE }]);
});

test('in the side bar, a Claude Code edit\'s diff opens in the active group with the focus left in the page, Accept and Reject shown', async () => {
  const c = open({ sidebar: true, files: 1 });
  try {
    c.ask('k3m1', '/w/file0.txt');
    assert.ok(await until(() => c.ui.calls.length === 1), 'it opens by itself');
    await until(() => !!c.ui.diffGroup('k3m1'));
    assert.deepEqual(c.ui.calls.map((x) => [x.id, x.opts.preserveFocus, x.opts.viewColumn]), [['vscode.diff', true, undefined]]);
    assert.equal(c.ui.focus(), 'page', 'the focus stays in the conversation');
    assert.ok(c.ui.answersShown('k3m1'), 'in the active group, where its title bar has the answers');
    assert.equal(c.vscode.rec.commands.filter((x) => /^workbench\.action\.focus\w+EditorGroup$/.test(x[0])).length, 0, 'no group is focused');
  } finally { c.chat.dispose(); }
});

test('in its tab, with the conversation in front, a Claude Code edit\'s diff in another group makes that group the active one, the focus left in the page', async () => {
  const c = open({ files: 1 });
  try {
    c.ask('k3m2', '/w/file0.txt');
    assert.ok(await until(() => c.ui.calls.length === 1), 'it opens by itself');
    await until(() => !!c.ui.diffGroup('k3m2'));
    const [call] = c.ui.calls;
    assert.equal(call.id, '_workbench.diff');
    assert.deepEqual(call.opts, [1, { pinned: true, override: 'default', preserveFocus: true, inactive: false, activation: RD.ACTIVATE }]);
    assert.equal(c.ui.focus(), 'page', 'the focus stays in the conversation');
    assert.equal(c.ui.diffGroup('k3m2').viewColumn, 2);
    assert.ok(c.ui.answersShown('k3m2'), 'its group is the active one, where its title bar has the answers');
    assert.equal(c.vscode.rec.commands.filter((x) => /^workbench\.action\.focus\w+EditorGroup$/.test(x[0])).length, 0, 'no group is focused');
  } finally { c.chat.dispose(); }
});

test('should VS Code give the conversation\'s group the active place back a moment later, the diff\'s group is made the active one again, once', async () => {
  const c = open({ files: 1 });
  try {
    c.ask('k3m5', '/w/file0.txt');
    assert.ok(await until(() => c.ui.calls.length === 1 && c.ui.answersShown('k3m5')), 'it opens by itself, its group the active one');
    c.ui.takeBack();
    assert.equal(c.ui.answersShown('k3m5'), false, 'the conversation\'s group is the active one');
    assert.ok(await until(() => c.ui.calls.length === 2 && c.ui.answersShown('k3m5')), 'the diff\'s group is the active one again');
    assert.deepEqual([c.ui.calls[1].id, c.ui.calls[1].opts.preserveFocus, c.ui.calls[1].opts.viewColumn, c.ui.calls[1].opts.preview], ['vscode.diff', true, 2, false]);
    assert.equal(c.ui.focus(), 'page', 'the focus still in the conversation');
    /* Once only: a second time is the user's own. */
    c.ui.takeBack();
    for (let i = 0; i < 5; i++) await turnOver();
    assert.equal(c.ui.calls.length, 2);
    assert.equal(c.ui.answersShown('k3m5'), false);
  } finally { c.chat.dispose(); }
});

test('if VS Code gives the conversation\'s group the active place back while the diff opens, the diff\'s group is made the active one again', async () => {
  const c = open({ files: 1, backWhileOpening: true });
  try {
    c.ask('k3m6', '/w/file0.txt');
    assert.ok(await until(() => c.ui.calls.length === 2 && c.ui.answersShown('k3m6')), 'the diff\'s group is the active one again');
    assert.deepEqual(c.ui.calls.map((x) => x.id), ['_workbench.diff', 'vscode.diff']);
    assert.deepEqual([c.ui.calls[1].opts.preserveFocus, c.ui.calls[1].opts.viewColumn, c.ui.calls[1].opts.preview], [true, 2, false]);
    assert.equal(c.ui.focus(), 'page', 'the focus still in the conversation');
    assert.equal(c.vscode.rec.commands.filter((x) => /^workbench\.action\.focus\w+EditorGroup$/.test(x[0])).length, 0, 'no group is focused');
    /* Only that first hand back is undone: a later one is the user's own. */
    c.ui.takeBack();
    for (let i = 0; i < 5; i++) await turnOver();
    assert.equal(c.ui.calls.length, 2);
    assert.equal(c.ui.answersShown('k3m6'), false);
  } finally { c.chat.dispose(); }
});

test('a diff whose group stays the active one as it opens is not opened again', async () => {
  const c = open({ files: 1 });
  try {
    c.ask('k3m7', '/w/file0.txt');
    assert.ok(await until(() => c.ui.calls.length === 1 && c.ui.answersShown('k3m7')), 'it opens by itself, its group the active one');
    for (let i = 0; i < 10; i++) await turnOver();
    assert.deepEqual(c.ui.calls.map((x) => x.id), ['_workbench.diff']);
    /* ChatPanel still watches for a hand back that comes later. */
    c.ui.takeBack();
    assert.ok(await until(() => c.ui.calls.length === 2 && c.ui.answersShown('k3m7')), 'the diff\'s group is the active one again');
  } finally { c.chat.dispose(); }
});

test('the watch for that ends once the request is answered, and a bar of the diff pressed makes its group the active one again', () => {
  const src = require('fs').readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(src, /else if \(keeps && ahead\) this\.keepDiffAhead\(right\);/);
  assert.match(src, /if \(this\.disposed \|\| !openDiffs\.has\(right\.path\)\) \{ stop\(\); return; \}/);
  assert.match(src, /timer = this\.setTimer\(stop, KEEP_AHEAD_MS\);/);
  assert.match(src, /if \(thread && v\.panel && typeof v\.panel\.reactivateDiff === 'function'\) v\.panel\.reactivateDiff\(v\.uri\);/);
});

test('without _workbench.diff, the diff opens through vscode.diff and its group takes the focus, so that its answers still show', async () => {
  const c = open({ files: 1, workbench: false });
  try {
    c.ask('k3m3', '/w/file0.txt');
    assert.ok(await until(() => c.ui.calls.length === 2), 'it opens by itself');
    await until(() => c.ui.focus() === 'editor');
    assert.deepEqual(c.ui.calls.map((x) => x.id), ['_workbench.diff', 'vscode.diff']);
    assert.equal(c.ui.calls[1].opts.viewColumn, 2);
    assert.ok(c.ui.answersShown('k3m3'), 'its group is the active one');
    assert.deepEqual(c.vscode.rec.commands.filter((x) => /^workbench\.action\.focus\w+EditorGroup$/.test(x[0])).map((x) => x[0]), ['workbench.action.focusSecondEditorGroup']);
  } finally { c.chat.dispose(); }
});

test('an OpenCode page opens no diff by itself, and its View diff opens through vscode.diff and takes the focus', async () => {
  const c = open({ files: 1 }, 'opencode');
  try {
    c.ask('k3m4', '/w/file0.txt');
    for (let i = 0; i < 5; i++) await turnOver();
    assert.equal(c.ui.calls.length, 0, 'an OpenCode request opens none by itself');
    c.panel.fromPage({ type: 'viewDiff', requestId: 'k3m4' });
    assert.ok(await until(() => c.ui.calls.length === 1));
    await until(() => c.ui.focus() === 'editor');
    assert.equal(c.ui.calls[0].id, 'vscode.diff');
    assert.equal(c.ui.calls[0].opts.preserveFocus, false);
    assert.equal(c.ui.focus(), 'editor');
  } finally { c.chat.dispose(); }
});

test('chat-panel.js opens a Claude Code request\'s diff that opens by itself through openActive alone where its group has to become the active one', () => {
  const src = require('fs').readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(src, /const keeps = claude && byItself;/);
  assert.match(src, /keeps && ahead \? requestDiff\.openActive\(this\.vscode, left, right, title, opts\)/);
  assert.match(src, /if \(keeps \? ahead && activated !== true : focus && !behind\) await focusGroupOf\(this\.vscode, right\);/);
});
