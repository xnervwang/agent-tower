// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The file a message takes along when the editor in front is not a text editor of a file on disk: a notebook, a custom
 * editor such as the image preview, or an untitled document. Claude Code's panel (2.1.346, with the Claude Code Plus
 * patch that keeps only a URI on a file system or untitled) attaches each of them as the open file; another
 * extension's tab, a Markdown preview or a conversation tab of Agent Tower's own is not a file and goes with nothing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSelectionTracker } = require('../../src/host/selection');

class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputNotebook { constructor(uri, notebookType) { this.uri = uri; this.notebookType = notebookType; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
class TabInputNotebookDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }

const uri = (scheme, p, fragment = '') => ({ scheme, path: p, fsPath: p, fragment, toString: () => `${scheme}:${p}${fragment ? `#${fragment}` : ''}` });
const empty = { isEmpty: true, start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };

function fakeVscode() {
  const on = { sel: new Set(), vis: new Set(), act: new Set(), tabs: new Set(), groups: new Set() };
  const ev = (set) => (fn) => { set.add(fn); return { dispose: () => set.delete(fn) }; };
  const left = { isActive: false, activeTab: null, tabs: [] };
  const right = { isActive: true, activeTab: null, tabs: [] };
  const tabGroups = { all: [left, right], activeTabGroup: right, onDidChangeTabs: ev(on.tabs), onDidChangeTabGroups: ev(on.groups) };
  const window = { activeTextEditor: undefined, visibleTextEditors: [], tabGroups,
    onDidChangeTextEditorSelection: ev(on.sel), onDidChangeVisibleTextEditors: ev(on.vis), onDidChangeActiveTextEditor: ev(on.act) };
  const workspace = { notebookDocuments: [] };
  const vscode = { window, workspace, TabInputText, TabInputNotebook, TabInputCustom, TabInputNotebookDiff, TabInputWebview };
  /* Tab `input` in front of `group`, which takes the focus, and text editor `ed` active (undefined for none). */
  const show = (group, input, ed) => {
    const tab = { input, isActive: true, group };
    group.tabs = [tab];
    group.activeTab = tab;
    for (const g of tabGroups.all) g.isActive = g === group;
    tabGroups.activeTabGroup = group;
    window.activeTextEditor = ed;
    window.visibleTextEditors = tabGroups.all.flatMap((g) => (g.activeTab && g.activeTab.ed ? [g.activeTab.ed] : []));
    if (ed) { tab.ed = ed; if (!window.visibleTextEditors.includes(ed)) window.visibleTextEditors.push(ed); }
    for (const fn of [...on.tabs]) fn({ opened: [], closed: [], changed: [tab] });
    for (const fn of [...on.vis]) fn(window.visibleTextEditors);
    for (const fn of [...on.act]) fn(ed);
  };
  const textEditor = (u) => ({ document: { uri: u, fileName: u.fsPath, getText: () => '' }, selection: empty });
  return { vscode, window, workspace, left, right, show, textEditor };
}

const fileOf = (t) => { const f = t.context().file; return f && { path: f.path, name: f.name, label: f.label }; };

test('a notebook, an image preview and an untitled document in front go with a message as the open file, as in the Claude Code panel', () => {
  const v = fakeVscode();
  const tracker = createSelectionTracker({ vscode: v.vscode, settleMs: 1 });
  const sub = tracker.onDidChange(() => {});
  const chatTab = new TabInputCustom(uri('agenttowerchat-session', '/ses_1/Chat'), 'agentTower.chat.chat');
  v.show(v.left, chatTab, undefined);
  assert.equal(tracker.context().file, null, 'nothing in front but the chat');

  // The notebook's tab in front, no cell editor active: its file goes, by its name.
  const nb = uri('file', '/w/k12.ipynb');
  v.show(v.right, new TabInputNotebook(nb, 'jupyter-notebook'), undefined);
  assert.deepEqual(fileOf(tracker), { path: '/w/k12.ipynb', name: 'k12.ipynb', label: 'k12.ipynb' }, 'the notebook in front is the open file');
  v.show(v.left, chatTab, undefined);
  assert.deepEqual(fileOf(tracker), { path: '/w/k12.ipynb', name: 'k12.ipynb', label: 'k12.ipynb' }, 'moving into the chat tab keeps it while it is shown beside');

  // A cell of it active: still the notebook's file.
  const cell = v.textEditor(uri('vscode-notebook-cell', '/w/k12.ipynb', 'W1sZmlsZQ'));
  v.workspace.notebookDocuments = [{ uri: nb, getCells: () => [{ document: cell.document }] }];
  v.show(v.right, new TabInputNotebook(nb, 'jupyter-notebook'), cell);
  assert.deepEqual(fileOf(tracker), { path: '/w/k12.ipynb', name: 'k12.ipynb', label: 'k12.ipynb' }, 'a cell of the notebook is the notebook');
  assert.equal(tracker.context().selection, null);

  // The image preview, a custom editor of a file.
  v.show(v.right, new TabInputCustom(uri('file', '/w/art/october-2026-spending.png'), 'imagePreview.previewEditor'), undefined);
  assert.deepEqual(fileOf(tracker), { path: '/w/art/october-2026-spending.png', name: 'october-2026-spending.png', label: 'october-2026-spending.png' });

  // An untitled document: named as Claude Code's panel names it, Untitled-1.
  const untitled = v.textEditor(uri('untitled', 'Untitled-1'));
  v.show(v.right, new TabInputText(untitled.document.uri), untitled);
  assert.deepEqual(fileOf(tracker), { path: 'Untitled-1', name: 'Untitled-1', label: 'Untitled-1' });
  v.show(v.left, chatTab, undefined);
  assert.equal(fileOf(tracker).path, 'Untitled-1', 'kept while it is shown beside the chat');

  // A file on disk replaces it, then a Markdown preview (a webview) and another extension's custom editor take nothing.
  const rules = v.textEditor(uri('file', '/w/rules.py'));
  v.show(v.right, new TabInputText(rules.document.uri), rules);
  assert.equal(fileOf(tracker).path, '/w/rules.py');
  v.show(v.right, new TabInputWebview('markdown.preview'), undefined);
  assert.equal(tracker.context().file, null, 'once rules.py is hidden behind the preview, nothing goes');
  v.show(v.right, new TabInputCustom(uri('other-chat', '/conversation/1'), 'other.chat'), undefined);
  assert.equal(tracker.context().file, null, 'a custom editor of something that is not a file is not the open file');
  v.show(v.right, new TabInputNotebookDiff(uri('git', '/w/k12.ipynb'), nb), undefined);
  assert.equal(fileOf(tracker).path, '/w/k12.ipynb', 'a notebook diff goes as its modified side');

  // Hidden: the notebook's group shows something else, so nothing goes.
  v.show(v.right, new TabInputWebview('markdown.preview'), undefined);
  assert.equal(tracker.context().file, null);
  sub.dispose();
  tracker.dispose();
});

test('the notebook in front before the first chat tab opened counts', () => {
  const v = fakeVscode();
  const nb = uri('file', '/w/k28-note.ipynb');
  const tab = { input: new TabInputNotebook(nb, 'jupyter-notebook'), isActive: true, group: v.right };
  v.right.tabs = [tab];
  v.right.activeTab = tab;
  const tracker = createSelectionTracker({ vscode: v.vscode, settleMs: 1 });
  const sub = tracker.onDidChange(() => {});
  assert.equal(fileOf(tracker).path, '/w/k28-note.ipynb');
  sub.dispose();
  tracker.dispose();
});

test('a file the chat opened beside it for reading is not the open file, in a custom editor too', () => {
  const v = fakeVscode();
  const tracker = createSelectionTracker({ vscode: v.vscode, settleMs: 1 });
  const sub = tracker.onDidChange(() => {});
  tracker.aside('/w/figure.png');
  v.show(v.right, new TabInputCustom(uri('file', '/w/figure.png'), 'imagePreview.previewEditor'), undefined);
  assert.equal(tracker.context().file, null);
  sub.dispose();
  tracker.dispose();
});
