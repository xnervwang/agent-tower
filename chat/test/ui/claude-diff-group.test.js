// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the group a request's diff and an edit row's Open diff open in (chat/src/host/diff-group.js, wired in
 * chat-panel.js), as Claude Code's panel picks it, against a stand-in for VS Code's editor area: a request's diff opens
 * as a tab of its own in the group showing its file, else that of the text editor last in front, else the leftmost
 * with an editor in front, the conversation's own never, a new group beside only when none fits; one the queue opens
 * while the conversation is behind opens behind, keeping the focus, and comes to the front with the conversation; Open
 * diff picks the same way as a preview tab, the conversation taken as in front. An OpenCode page's diffs pick so too, a
 * Codex page's open beside as before. The panel's timers are replaced, so nothing here waits on the clock. Ids are made
 * up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { ChatPanel, DIFF_SCHEME, answerFromDiff } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { asDiff } = require('./workbench-diff');

const ROOT = path.join(__dirname, '..', '..');
const turnOver = () => new Promise((r) => setImmediate(r));
/* The panel reads an edited file with fs.promises.readFile before it opens the diff of an edit's row; that read is done
   off the event loop and can take longer than any number of turns of it on a busy machine. The reads it starts are
   kept here, and until() lets each one settle before it turns the loop again, so no wait depends on how fast the disk
   or the machine is. */
const reads = new Set();
const readFile = fs.promises.readFile;
fs.promises.readFile = (...args) => {
  const read = readFile(...args);
  reads.add(read);
  read.then(() => reads.delete(read), () => reads.delete(read));
  return read;
};
test.after(() => { fs.promises.readFile = readFile; });
const until = async (done) => {
  for (let i = 0; i < 300 && !done(); i++) {
    if (reads.size) await Promise.allSettled([...reads]);
    await turnOver();
  }
  return done();
};

class TabInputText { constructor(uri) { this.uri = uri; } }
class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
class TabInputTerminal {}
const NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];

/*
 * VS Code's editor area as far as the diffs use it. `layout` lists the groups left to right, each a list of tab specs,
 * the first in front: 'chat' the conversation's tab, 'chat:<id>' another conversation's, 'file:<path>', 'diff:<path of
 * a right side>', 'terminal'. Group `active` (1-based) is the active one. vscode.diff opens its tab once the call has
 * returned to the event loop, in the group of `viewColumn`, Beside being the one right of the active group, a new one at
 * the end; in front unless `background`, and making its group the active one unless it preserves the focus and is not
 * asked to (_workbench.diff, read as vscode.diff by workbench-diff.js), as the focusNthEditorGroup commands do, the text editor then in front told of. A preview tab takes the place of the group's
 * preview tab. A tab closed leaves the group's last tab in front; a group left with no tab closes. The panel is active
 * while its tab is in front of the active group; reveal() makes it so.
 */
function editorArea(vscode, panel, layout, { active = 1 } = {}) {
  const groups = [];
  let current = null;
  const editors = new vscode.EventEmitter();
  const chatTab = { label: 'Claude Code', input: new TabInputCustom(Uri.from({ scheme: 'agenttowerchat-session', path: '/c9a1' }), 'agentTower.chat.chat') };
  const tabOf = (spec) => {
    if (spec === 'chat') return chatTab;
    if (spec === 'terminal') return { label: 'bash', input: new TabInputTerminal() };
    const [kind, rest] = [spec.slice(0, spec.indexOf(':')), spec.slice(spec.indexOf(':') + 1)];
    if (kind === 'chat') return { label: 'Claude Code', input: new TabInputCustom(Uri.from({ scheme: 'agenttowerchat-session', path: `/${rest}` }), 'agentTower.chat.chat') };
    if (kind === 'file') return { label: path.basename(rest), input: new TabInputText(Uri.file(rest)) };
    return { label: path.basename(rest), input: new TabInputTextDiff(Uri.from({ scheme: DIFF_SCHEME, path: rest.replace('after', 'before') }), Uri.from({ scheme: DIFF_SCHEME, path: rest })) };
  };
  const group = () => {
    const g = { viewColumn: groups.length + 1, tabs: [], activeTab: null, get isActive() { return g === current; } };
    groups.push(g);
    return g;
  };
  for (const specs of layout) {
    const g = group();
    for (const s of specs) { const t = tabOf(s); t.group = g; g.tabs.push(t); }
    g.activeTab = g.tabs[0] || null;
  }
  current = groups[active - 1];
  /* The text editor VS Code tells of with a group in front: a file's, in the group's column; a diff's sides, which are
     editors embedded in the diff, with none. */
  const textIn = (g) => {
    const t = g && g.activeTab;
    if (t && t.input instanceof TabInputText) return { viewColumn: g.viewColumn, document: { uri: t.input.uri } };
    if (t && t.input instanceof TabInputTextDiff) return { viewColumn: undefined, document: { uri: t.input.modified } };
    return undefined;
  };
  const moveTo = (g) => { current = g; editors.fire(textIn(g)); };
  const selections = new vscode.EventEmitter();
  Object.assign(vscode, { TabInputText, TabInputTextDiff, TabInputCustom, TabInputTerminal });
  vscode.ViewColumn = { Active: -1, Beside: -2, One: 1 };
  vscode.window.onDidChangeActiveTextEditor = editors.event;
  vscode.window.onDidChangeTextEditorSelection = selections.event;
  vscode.window.activeTextEditor = textIn(current);
  vscode.window.tabGroups = {
    get all() { return groups; },
    get activeTabGroup() { return current; },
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
          if (current === g) current = groups[0];
        }
      }
      return true;
    },
  };
  const diffCalls = [];
  const focusCalls = [];
  const run = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (...args) => {
    const [id, left, right, title, opts = {}] = asDiff(args);
    if (id === 'vscode.getEditorLayout') return { orientation: 0, groups: groups.map(() => ({ size: 1 })) };
    const focus = /^workbench\.action\.focus(\w+)EditorGroup$/.exec(id);
    if (focus && groups[NAMES.indexOf(focus[1])]) { focusCalls.push(NAMES.indexOf(focus[1]) + 1); moveTo(groups[NAMES.indexOf(focus[1])]); }
    if (id === 'vscode.diff') {
      diffCalls.push({ id: right.path.split('/')[1], kind: right.path.split('/')[2], title, opts });
      await turnOver();
      const column = opts.viewColumn === vscode.ViewColumn.Beside ? current.viewColumn + 1 : opts.viewColumn || current.viewColumn;
      const g = groups.find((x) => x.viewColumn === column) || group();
      let tab = g.tabs.find((t) => t.input instanceof TabInputTextDiff && t.input.modified.toString() === right.toString());
      if (!tab) {
        const preview = opts.preview ? g.tabs.find((t) => t.isPreview) : null;
        if (preview) g.tabs.splice(g.tabs.indexOf(preview), 1);
        tab = { label: title, input: new TabInputTextDiff(left, right), group: g, isPreview: !!opts.preview };
        g.tabs.push(tab);
      }
      if (!opts.background) g.activeTab = tab;
      if (!opts.preserveFocus || opts.activates) moveTo(g);
    }
    return run(...args);
  };
  Object.defineProperty(panel, 'viewColumn', { configurable: true, get: () => (chatTab.group ? chatTab.group.viewColumn : undefined) });
  Object.defineProperty(panel, 'active', { configurable: true, get: () => !!chatTab.group && current === chatTab.group && chatTab.group.activeTab === chatTab });
  let revealed = 0;
  panel.reveal = () => { revealed++; chatTab.group.activeTab = chatTab; moveTo(chatTab.group); };
  /* Each group's tabs by label, the one in front first. */
  const shape = () => groups.map((g) => [g.activeTab, ...g.tabs.filter((t) => t !== g.activeTab)].filter(Boolean).map((t) => t.label));
  const focusGroup = (n) => vscode.commands.executeCommand(`workbench.action.focus${NAMES[n - 1]}EditorGroup`);
  /* The user moves or selects with `kind` (1 the keyboard, 2 the mouse, undefined a command) in the document `uri`. */
  const select = (kind, uri) => selections.fire({ kind, textEditor: { document: { uri } }, selections: [] });
  return { groups, diffCalls, focusCalls, shape, focusGroup, chatTab, select, revealed: () => revealed, activeColumn: () => current.viewColumn };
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
const TAB = (file) => `${path.basename(file)} · Claude Code`;

function open(layout, { engine = 'claude', active = 1 } = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const ui = editorArea(vscode, panel, layout, { active });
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

test("a request's diff with no tab yet opens in the group showing its file, as a tab of its own, not beside the conversation", async () => {
  const c = open([['chat'], ['file:/w/notes.md'], ['file:/w/alpha.txt']]);
  try {
    c.ask('q7a1', '/w/alpha.txt');
    assert.ok(await until(() => c.ui.diffCalls.length === 1), 'it opens by itself');
    const { opts } = c.ui.diffCalls[0];
    assert.equal(opts.viewColumn, 3, 'in the group showing alpha.txt');
    assert.equal(opts.preview, false, 'a tab of its own');
    assert.equal(opts.override, true, "in VS Code's text diff, whatever editor is set for the file");
    assert.ok(!opts.background && opts.preserveFocus && opts.activates, 'in front, its group made the active one, the focus left in the conversation');
    await until(() => c.ui.shape()[2].length === 2);
    assert.deepEqual(c.ui.shape(), [['Claude Code'], ['notes.md'], [TAB('/w/alpha.txt'), 'alpha.txt']], 'in front of the file, no fourth group');
  } finally { c.chat.dispose(); }
});

test('with no group showing its file, the group of the text editor last in front', async () => {
  const c = open([['chat'], ['file:/w/a.txt'], ['file:/w/b.txt']]);
  try {
    await c.ui.focusGroup(3);
    await c.ui.focusGroup(1);
    c.ask('q7b1', '/w/zeta.txt');
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    assert.equal(c.ui.diffCalls[0].opts.viewColumn, 3, 'b.txt was the text editor last in front');
  } finally { c.chat.dispose(); }
});

test('else the leftmost group with an editor in front; else an empty group; the conversation alone, a new group beside it', async () => {
  const a = open([['chat'], ['terminal'], ['file:/w/a.txt'], ['file:/w/b.txt']]);
  try {
    a.ask('q7c1', '/w/zeta.txt');
    assert.ok(await until(() => a.ui.diffCalls.length === 1));
    assert.equal(a.ui.diffCalls[0].opts.viewColumn, 3, 'the leftmost group with an editor in front, past the terminal');
  } finally { a.chat.dispose(); }
  const b = open([['chat'], ['terminal'], []]);
  try {
    b.ask('q7c2', '/w/zeta.txt');
    assert.ok(await until(() => b.ui.diffCalls.length === 1));
    assert.equal(b.ui.diffCalls[0].opts.viewColumn, 3, 'an empty group');
  } finally { b.chat.dispose(); }
  const d = open([['chat']]);
  try {
    d.ask('q7c3', '/w/zeta.txt');
    assert.ok(await until(() => d.ui.diffCalls.length === 1));
    assert.equal(d.ui.diffCalls[0].opts.viewColumn, d.vscode.ViewColumn.Beside, 'beside the conversation');
    await until(() => d.ui.groups.length === 2);
    assert.deepEqual(d.ui.shape(), [['Claude Code'], [TAB('/w/zeta.txt')]]);
  } finally { d.chat.dispose(); }
});

test("the conversation's own group is left out: with a file in front of a group left of it, the diff opens there, not in a new group to its right", async () => {
  const c = open([['file:/w/main.c'], ['chat', 'file:/w/beta.txt']], { active: 2 });
  try {
    c.ask('q7d1', '/w/beta.txt');
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    assert.equal(c.ui.diffCalls[0].opts.viewColumn, 1);
    await until(() => c.ui.shape()[0].length === 2);
    assert.equal(c.ui.groups.length, 2, 'no third group');
  } finally { c.chat.dispose(); }
});

test('one the queue opens while the conversation is behind opens behind the tab in front of the active group, keeping the focus, and comes to the front with the conversation', async () => {
  const c = open([['chat'], ['file:/w/notes.md']], { active: 2 });
  try {
    assert.equal(c.panel.active, false, 'the conversation is behind: notes.md is being typed in');
    c.ask('q7e1', '/w/alpha.txt');
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    const { opts } = c.ui.diffCalls[0];
    assert.equal(opts.background, true, 'behind');
    assert.equal(opts.preserveFocus, true, 'the focus left where it is');
    assert.equal(opts.viewColumn, undefined, 'in the active group, where an editor is in front');
    await until(() => c.ui.shape()[1].length === 2);
    assert.deepEqual(c.ui.shape(), [['Claude Code'], ['notes.md', TAB('/w/alpha.txt')]], 'notes.md stays in front');
    assert.equal(c.ui.activeColumn(), 2, 'and its group the active one');
    assert.deepEqual(c.ui.focusCalls, [], 'no group is made the active one');
    /* The conversation comes to the front. */
    await c.ui.focusGroup(1);
    c.panel.show();
    assert.ok(await until(() => c.ui.diffCalls.length === 2), 'the diff opens again');
    assert.deepEqual({ column: c.ui.diffCalls[1].opts.viewColumn, preserveFocus: c.ui.diffCalls[1].opts.preserveFocus, background: !!c.ui.diffCalls[1].opts.background },
      { column: 2, preserveFocus: true, background: false }, 'in its group, the focus left in the conversation');
    await turnOver();
    assert.deepEqual(c.ui.shape(), [['Claude Code'], [TAB('/w/alpha.txt'), 'notes.md']], 'now in front of notes.md');
    assert.equal(c.ui.activeColumn(), 1, 'the conversation stays the active group');
    c.panel.show();
    await turnOver();
    assert.equal(c.ui.diffCalls.length, 2, 'once only');
  } finally { c.chat.dispose(); }
});

test('once the request before was allowed in its title bar, the next one the queue opens opens in front in the active group, the conversation behind', async () => {
  const c = open([['chat']]);
  try {
    c.ask('q7f1', '/w/alpha.txt');
    c.ask('q7f2', '/w/beta.txt');
    c.ask('q7f3', '/w/gamma.txt');
    assert.ok(await until(() => c.ui.groups.length === 2 && c.ui.shape()[1].length === 1), "the first one's diff opens beside the conversation");
    /* View diff on the third one's card, pressed in the conversation. */
    await c.ui.focusGroup(1);
    c.panel.fromPage({ type: 'viewDiff', requestId: 'q7f3' });
    assert.ok(await until(() => c.ui.shape()[1].length === 2));
    assert.equal(c.ui.diffCalls[1].opts.viewColumn, 2, 'in the group with the other diff in front');
    /* Accept in the first one's title bar: its group is the active one. */
    await c.ui.focusGroup(2);
    assert.equal(answerFromDiff(Uri.from({ scheme: DIFF_SCHEME, path: '/q7f1/after/alpha.txt' }), 'allowOnce'), true);
    c.conversation.emit({ type: 'permissionSettled', requestId: 'q7f1', decision: 'allowOnce' });
    assert.ok(await until(() => c.ui.shape()[1].length === 1), 'its tab closes');
    c.timers.run();
    assert.ok(await until(() => c.ui.diffCalls.some((d) => d.id === 'q7f2')), "the next request's diff opens by itself");
    const next = c.ui.diffCalls.find((d) => d.id === 'q7f2').opts;
    assert.ok(!next.background && next.preserveFocus && !next.activates, 'in front, the focus left where it is');
    assert.equal(next.viewColumn, undefined, 'in the active group, the one of the other diff');
    await until(() => c.ui.shape()[1].length === 2);
    assert.deepEqual(c.ui.shape(), [['Claude Code'], [TAB('/w/beta.txt'), TAB('/w/gamma.txt')]], 'in front of it, and no third group');
  } finally { c.chat.dispose(); }
});

/* A conversation whose first request's diff opened in front of notes.md in the second group, the conversation in
   front, and whose second request waits; `answer` answers the first, in its title bar or from its card, with the
   second group the active one. */
async function twoWaiting(answer) {
  const c = open([['chat'], ['file:/w/notes.md']]);
  c.ask('q7j1', '/w/alpha.txt');
  c.ask('q7j2', '/w/beta.txt');
  assert.ok(await until(() => c.ui.shape()[1].length === 2), "the first one's diff opens");
  assert.equal(c.ui.diffCalls[0].opts.viewColumn, 2, 'in the group with notes.md in front');
  await c.ui.focusGroup(2);
  if (answer === 'title bar') assert.equal(answerFromDiff(Uri.from({ scheme: DIFF_SCHEME, path: '/q7j1/after/alpha.txt' }), 'allowOnce'), true);
  c.conversation.emit({ type: 'permissionSettled', requestId: 'q7j1', decision: 'allowOnce' });
  assert.ok(await until(() => c.ui.shape()[1].length === 1), 'its tab closes, notes.md in front again');
  assert.equal(c.panel.active, false, 'the conversation behind');
  return c;
}
const nextOpts = async (c) => {
  c.timers.run();
  assert.ok(await until(() => c.ui.diffCalls.some((d) => d.id === 'q7j2')), "the next request's diff opens by itself");
  return c.ui.diffCalls.find((d) => d.id === 'q7j2').opts;
};

test("allowed in its title bar: the next request's diff opens in front of the file in front of the active group, as the user goes through the diffs still", async () => {
  const c = await twoWaiting('title bar');
  try {
    const next = await nextOpts(c);
    assert.deepEqual([next.viewColumn, !!next.background, !!next.preserveFocus], [undefined, false, true], 'in the active group, in front, the focus left where it is');
    await until(() => c.ui.shape()[1][0] === TAB('/w/beta.txt'));
    assert.deepEqual(c.ui.shape(), [['Claude Code'], [TAB('/w/beta.txt'), 'notes.md']]);
  } finally { c.chat.dispose(); }
});

test('a move or a selection of the user in another document ends that: the next one then opens behind; one by a command, or in that diff, does not', async () => {
  const c = await twoWaiting('title bar');
  try {
    c.ui.select(undefined, Uri.file('/w/notes.md'));
    c.ui.select(1, Uri.from({ scheme: DIFF_SCHEME, path: '/q7j1/after/alpha.txt' }));
    c.ui.select(2, Uri.file('/w/notes.md'));
    const next = await nextOpts(c);
    assert.deepEqual([!!next.background, !!next.preserveFocus], [true, true], 'behind notes.md, the focus left in it');
  } finally { c.chat.dispose(); }
  const d = await twoWaiting('title bar');
  try {
    d.ui.select(undefined, Uri.file('/w/notes.md'));
    d.ui.select(1, Uri.from({ scheme: DIFF_SCHEME, path: '/q7j1/after/alpha.txt' }));
    const next = await nextOpts(d);
    assert.equal(!!next.background, false, 'a command, or the diff that was allowed, leaves it: in front');
  } finally { d.chat.dispose(); }
});

test("answered from its card instead: the watch begun when the first diff opened holds until the conversation comes to the front", async () => {
  const c = await twoWaiting('card');
  try {
    const next = await nextOpts(c);
    assert.equal(!!next.background, false, 'not yet in front since: the next opens in front');
  } finally { c.chat.dispose(); }
  const d = open([['chat'], ['file:/w/notes.md']]);
  try {
    d.ask('q7j1', '/w/alpha.txt');
    d.ask('q7j2', '/w/beta.txt');
    assert.ok(await until(() => d.ui.shape()[1].length === 2));
    /* The conversation comes to the front, then the second group is the active one again. */
    await d.ui.focusGroup(1);
    d.panel.show();
    await d.ui.focusGroup(2);
    d.conversation.emit({ type: 'permissionSettled', requestId: 'q7j1', decision: 'allowOnce' });
    assert.ok(await until(() => d.ui.shape()[1].length === 1));
    const next = await nextOpts(d);
    assert.deepEqual([!!next.background, !!next.preserveFocus], [true, true], 'once the conversation was in front: behind');
  } finally { d.chat.dispose(); }
});

test("an OpenCode page's request diff picks its group the same way, as a tab of its own; a Codex page's opens beside the conversation as a preview tab", async () => {
  const o = open([['chat'], ['file:/w/notes.md']], { engine: 'opencode' });
  try {
    o.ask('q7g1', '/w/alpha.txt');
    o.panel.fromPage({ type: 'viewDiff', requestId: 'q7g1' });
    assert.ok(await until(() => o.ui.diffCalls.length === 1));
    const { opts, title } = o.ui.diffCalls[0];
    assert.deepEqual([opts.viewColumn, opts.preview, opts.override], [2, false, true]);
    assert.equal(title, 'alpha.txt (proposed change)');
  } finally { o.chat.dispose(); }
  const x = open([['chat'], ['file:/w/notes.md']], { engine: 'codex' });
  try {
    x.ask('q7g2', '/w/alpha.txt');
    x.panel.fromPage({ type: 'viewDiff', requestId: 'q7g2' });
    assert.ok(await until(() => x.ui.diffCalls.length === 1));
    const { opts } = x.ui.diffCalls[0];
    assert.deepEqual([opts.viewColumn, opts.preview, opts.override], [x.vscode.ViewColumn.Beside, true, undefined]);
  } finally { x.chat.dispose(); }
});

/* A page of `engine` whose state has an Edit of `file` done, and that call's row's id. */
function withEdit(c, file) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: c.conversation.engine });
  s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 2 }, { type: 'toolCall', id: 'k1', name: 'Edit', input: { file_path: file, old_string: 'let x = 1;', new_string: 'let x = 2;' }, at: 3 }], s, 3);
  c.chat.state = s;
  return s.items.find((i) => i.kind === 'tool').id;
}

test("Open diff on an edit's row opens a preview tab in the group picked with the conversation taken as in front, not beside the active group", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diff-group-'));
  const file = path.join(dir, 'a.js');
  fs.writeFileSync(file, 'top\nlet x = 2;\n');
  const c = open([['chat'], ['file:/w/notes.md']], { active: 2 });
  try {
    const id = withEdit(c, file);
    c.panel.fromPage({ type: 'openToolDiff', itemId: id });
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    const { opts, kind } = c.ui.diffCalls[0];
    assert.equal(kind, 'edit-after');
    assert.deepEqual([opts.viewColumn, opts.preview, opts.override], [2, true, false], 'the group with notes.md in front, a preview tab');
    assert.equal(c.ui.revealed(), 0);
    await until(() => c.ui.shape()[1].length === 2);
    assert.equal(c.ui.groups.length, 2, 'no third group');
  } finally { c.chat.dispose(); }
});

test('Open diff beside the conversation makes it the active group first; a group picked that holds a request diff is used still', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diff-group-'));
  const file = path.join(dir, 'a.js');
  fs.writeFileSync(file, 'top\nlet x = 2;\n');
  const c = open([['chat'], ['chat:c9a2']], { active: 2 });
  try {
    const id = withEdit(c, file);
    c.panel.fromPage({ type: 'openToolDiff', itemId: id });
    assert.ok(await until(() => c.ui.diffCalls.length === 1));
    assert.equal(c.ui.diffCalls[0].opts.viewColumn, c.vscode.ViewColumn.Beside, 'another conversation in front of the other group: beside');
    assert.equal(c.ui.revealed(), 1, 'the conversation made the active one first');
    await until(() => c.ui.shape()[1].length === 2);
    assert.equal(c.ui.shape()[1][0], 'a.js (Claude’s edit)', 'in the group right of the conversation, not right of the other conversation');
    assert.equal(c.ui.groups.length, 2, 'no third group');
  } finally { c.chat.dispose(); }
  const d = open([['chat'], ['file:/w/notes.md', 'diff:/q7h1/after/beta.txt']]);
  try {
    const id = withEdit(d, file);
    d.panel.fromPage({ type: 'openToolDiff', itemId: id });
    assert.ok(await until(() => d.ui.diffCalls.length === 1));
    assert.equal(d.ui.diffCalls[0].opts.viewColumn, 2,
      "in the group picked, though it holds a request's diff, where Claude Code's panel shows the change in the conversation instead");
  } finally { d.chat.dispose(); }
});
