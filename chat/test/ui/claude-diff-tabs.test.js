// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the diff tab of a Claude Code request to change a file, against a stand-in for VS Code's editor groups and
 * tabs: View diff on a request whose diff is open already brings that tab to the front instead of opening another in a
 * new group; a tab drawing a conversation's history when it opens (replay, as chat/index.js does for a tab restored
 * after a window reload) opens no diff for the requests answered in it, and View diff on an answered one opens it
 * without its answers, while the first request still waiting then opens its diff by itself, with its answers; a request answered while its diff opens leaves no tab behind; the tab is named "<file> · Claude Code" and
 * has Accept Proposed Changes and Reject Proposed Changes in its title bar, while a Codex or OpenCode request's diff
 * keeps its name and Allow Once, Allow in This Project and Deny.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel, DIFF_SCHEME, OPEN_DIFFS_KEY, PROPOSED_DIFFS_KEY, answerFromDiff, decideChange } = require('../../src/ui/chat-panel');
const { MOST_CHANGES } = require('../../src/ui/diff-review');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const pkg = require('../../../package.json');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/*
 * VS Code's editor groups as far as the diffs use them. vscode.diff opens its tab once the call has returned to the
 * event loop, as the real editor does: in the group of `viewColumn`, Beside being the one right of the active group (a
 * new one at the end), and a tab with the same right side already there is made the group's active tab instead of a
 * second one. A call that does not preserve the focus makes that group the active one, as do the focusNthEditorGroup
 * commands. A group left with no tab closes. The window starts with one group holding a text editor, the chat page
 * being in the side bar, so that a click on its View diff leaves the active group where it was.
 */
function withGroups(vscode) {
  class TabInputTextDiff { constructor(original, modified) { this.original = original; this.modified = modified; } }
  const groups = [];
  let active = null;
  const group = () => {
    const g = { viewColumn: groups.length + 1, tabs: [], activeTab: null, get isActive() { return g === active; } };
    groups.push(g);
    return g;
  };
  active = group();
  active.tabs.push({ label: 'README.md', input: { uri: Uri.file('/w/README.md') }, group: active });
  const NAMES = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
  vscode.TabInputTextDiff = TabInputTextDiff;
  vscode.ViewColumn = { Active: -1, Beside: -2 };
  vscode.window.tabGroups = {
    get all() { return groups; },
    get activeTabGroup() { return active; },
    close: async (tabs) => {
      for (const t of [].concat(tabs)) {
        const g = t.group;
        const at = g.tabs.indexOf(t);
        if (at >= 0) g.tabs.splice(at, 1);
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
    const [id, left, right, title, opts = {}] = args;
    const focus = /^workbench\.action\.focus(\w+)EditorGroup$/.exec(id);
    if (focus && groups[NAMES.indexOf(focus[1])]) active = groups[NAMES.indexOf(focus[1])];
    if (id === 'vscode.diff') {
      diffCalls.push({ right: right.toString(), title, column: opts.viewColumn });
      await new Promise((r) => setImmediate(r));
      const column = opts.viewColumn === vscode.ViewColumn.Beside ? active.viewColumn + 1 : opts.viewColumn || active.viewColumn;
      const g = groups.find((x) => x.viewColumn === column) || group();
      let tab = g.tabs.find((t) => t.input instanceof TabInputTextDiff && t.input.modified.toString() === right.toString());
      if (!tab) { tab = { label: title, input: new TabInputTextDiff(left, right), group: g }; g.tabs.push(tab); }
      g.activeTab = tab;
      if (!opts.preserveFocus) active = g;
    }
    return run(...args);
  };
  const diffTabs = () => groups.flatMap((g) => g.tabs).filter((t) => t.input instanceof TabInputTextDiff);
  return { groups, diffCalls, diffTabs, active: () => active };
}

const BEFORE = '[project]\nname = "demo"\nversion = "0.1.0"\n';
const AFTER = '[project]\nname = "demo"\nversion = "0.2.0"\n';
const editRequest = (file, before = BEFORE, after = AFTER) => ({ kind: 'edit', tool: 'Edit', title: 'Allow Edit?', path: file, diff: { path: file, before, after } });
const writeRequest = (file, after) => ({ kind: 'write', tool: 'Write', title: 'Allow Write?', path: file, diff: { path: file, before: '', after } });

function setup(engine = 'claude', timers = {}) {
  const vscode = createFakeVscode();
  const ui = withGroups(vscode);
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const responses = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: (...a) => { responses.push(a); }, ...timers });
  const context = (key) => { const c = vscode.rec.commands.filter((x) => x[0] === 'setContext' && x[1] === key).pop(); return c ? c[2] : undefined; };
  return { vscode, ui, panel, conversation, chat, responses, context };
}

/* A turn of a Claude Code conversation in which it asked to change `file` and was answered `decision`, as the
   conversation host keeps it. */
function answeredTurn(n, file, request, decision) {
  const toolId = `toolu_${n}a7Fq`;
  return [
    { type: 'turnStart', turnId: `turn-${n}`, at: 1000 * n },
    { type: 'userMessage', text: `change ${path.basename(file)}`, at: 1000 * n },
    { type: 'toolCall', id: toolId, name: request.tool, input: { file_path: file }, at: 1000 * n + 1 },
    { type: 'permission', requestId: `req-${n}`, toolId, request, at: 1000 * n + 2 },
    { type: 'permissionSettled', requestId: `req-${n}`, decision, at: 1000 * n + 3 },
    { type: 'toolResult', id: toolId, content: decision === 'deny' ? 'The user rejected this change.' : 'Done.', isError: decision === 'deny', at: 1000 * n + 4 },
    { type: 'turnEnd', turnId: `turn-${n}`, reason: 'endTurn', at: 1000 * n + 5 },
  ];
}

test('View diff on a request whose diff the request opened already brings that tab to the front, in its own group', async () => {
  const { vscode, ui, panel, conversation, chat, context } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: editRequest('/w/pyproject.toml') });
    await settle();
    assert.equal(ui.diffCalls.length, 1, 'the request opened its diff by itself');
    assert.equal(ui.diffCalls[0].column, undefined, "in the active group, as Claude Code's panel opens one for a conversation in the side bar");
    assert.equal(ui.groups.length, 1, 'in front of the editor that was in front, no group added');
    assert.equal(ui.active().viewColumn, 1, 'and the diff\'s group is the active one');
    const right = ui.diffTabs()[0].input.modified;
    panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
    await settle();
    assert.equal(ui.diffCalls.length, 2);
    assert.equal(ui.diffCalls[1].column, 1, 'View diff opens it in the group that has it, named, not beside it');
    assert.equal(ui.groups.length, 1, 'no new group');
    assert.equal(ui.diffTabs().length, 1, 'one tab of the diff');
    assert.equal(ui.groups[0].activeTab, ui.diffTabs()[0]);
    /* Again from the first group, View diff still brings the same tab to the front. */
    await vscode.commands.executeCommand('workbench.action.focusFirstEditorGroup');
    assert.equal(ui.active().viewColumn, 1);
    panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
    await settle();
    assert.equal(ui.diffCalls[2].column, 1);
    assert.deepEqual([ui.groups.length, ui.diffTabs().length], [1, 1]);
    assert.deepEqual(context(OPEN_DIFFS_KEY), [right.path], 'its answers still in its title bar');
    assert.deepEqual(context(PROPOSED_DIFFS_KEY), [right.path]);
  } finally { chat.dispose(); }
});

test('two View diff clicks while the diff is still opening open one tab', async () => {
  const { ui, panel, conversation, chat } = setup('opencode');
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: editRequest('/w/pyproject.toml') });
    await settle();
    assert.equal(ui.diffCalls.length, 0, 'an OpenCode request does not open one by itself');
    panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
    panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
    await settle();
    assert.deepEqual(ui.diffCalls.map((c) => c.column), [undefined, 1], 'the second waits for the first tab and brings it to the front in its group');
    assert.deepEqual([ui.groups.length, ui.diffTabs().length], [1, 1]);
  } finally { chat.dispose(); }
});

test('a tab restored with a history of answered requests opens none of their diffs; View diff on one opens it without its answers', async () => {
  const { vscode, ui, panel, chat, context } = setup();
  try {
    /* As chat/index.js draws a tab's conversation when the tab opens: the panel is made, then the history replayed. */
    chat.replay([
      ...answeredTurn(1, '/w/pyproject.toml', editRequest('/w/pyproject.toml'), 'allowOnce'),
      ...answeredTurn(2, '/w/.gitignore', writeRequest('/w/.gitignore', 'node_modules/\n'), 'deny'),
      ...answeredTurn(3, '/w/sub/.gitignore', writeRequest('/w/sub/.gitignore', 'dist/\n'), 'allowSession'),
      ...answeredTurn(4, '/w/README.txt', writeRequest('/w/README.txt', 'Demo\n'), 'allowOnce'),
    ], null);
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.equal(ui.diffCalls.length, 0, 'no vscode.diff for a request of the history');
    assert.deepEqual([ui.groups.length, ui.diffTabs().length], [1, 0], 'no editor group of its own either');
    assert.equal(vscode.rec.commands.filter((c) => c[0] === 'setContext' && c[1] === OPEN_DIFFS_KEY && c[2].length).length, 0);
    /* View diff on an answered request: its diff, with no answers in its title bar. */
    panel.fromPage({ type: 'viewDiff', requestId: 'req-2' });
    await settle();
    assert.equal(ui.diffCalls.length, 1);
    assert.equal(ui.diffTabs()[0].label, '.gitignore · Claude Code');
    assert.equal(context(OPEN_DIFFS_KEY), undefined, 'not among the diffs whose title bar has answers');
    assert.equal(context(PROPOSED_DIFFS_KEY), undefined);
    panel.fromPage({ type: 'viewDiff', requestId: 'req-2' });
    await settle();
    assert.deepEqual([ui.groups.length, ui.diffTabs().length], [1, 1], 'and a second click brings that one to the front');
  } finally { chat.dispose(); }
});

test('a request still waiting at the end of the history opens its diff by itself with its answers, as after a reload; one that comes after opens by itself', async () => {
  /* The panel's timers held, so that the moment the queue waits before it opens the diff is this test's to end. */
  const held = [];
  const { ui, panel, conversation, chat, responses, context } = setup('claude', { setTimer: (fn) => { held.push(fn); return held.length; }, clearTimer: () => {} });
  try {
    chat.replay([
      ...answeredTurn(1, '/w/pyproject.toml', editRequest('/w/pyproject.toml'), 'allowOnce'),
      { type: 'turnStart', turnId: 'turn-2', at: 5000 },
      { type: 'userMessage', text: 'bump it again', at: 5000 },
      { type: 'permission', requestId: 'req-2', request: editRequest('/w/pyproject.toml', AFTER, AFTER.replace('0.2.0', '0.3.0')), at: 5001 },
    ], null);
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.equal(ui.diffCalls.length, 0, 'not while the history is drawn');
    for (const fn of held.splice(0)) fn();
    await settle();
    assert.equal(ui.diffCalls.length, 1, 'then the waiting request opens its diff by itself');
    const waiting = ui.diffTabs()[0].input.modified;
    assert.deepEqual(context(PROPOSED_DIFFS_KEY), [waiting.path], 'Accept and Reject Proposed Changes in its title bar');
    assert.equal(answerFromDiff(waiting, 'deny'), true);
    await settle();
    assert.deepEqual(responses.pop(), ['req-2', 'deny']);
    assert.equal(ui.diffTabs().length, 0, 'the answer closes it');
    /* A request that comes now, after the history. */
    conversation.emit({ type: 'permissionSettled', requestId: 'req-2', decision: 'deny' });
    conversation.emit({ type: 'turnEnd', turnId: 'turn-2', reason: 'endTurn' });
    conversation.emit({ type: 'turnStart', turnId: 'turn-3' });
    conversation.emit({ type: 'permission', requestId: 'req-3', request: writeRequest('/w/notes.md', '# Notes\n') });
    await settle();
    assert.equal(ui.diffCalls.length, 2, 'opens by itself');
    assert.equal(ui.diffTabs()[0].label, 'notes.md · Claude Code');
  } finally { chat.dispose(); }
});

test('a request answered while its diff opens, as an edit allowed without asking is, leaves no tab', async () => {
  const { ui, panel, conversation, chat, context } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: editRequest('/w/pyproject.toml') });
    conversation.emit({ type: 'permissionSettled', requestId: 'r1', decision: 'allowOnce' });
    await settle();
    assert.equal(ui.diffCalls.length, 1);
    assert.deepEqual([ui.groups.length, ui.diffTabs().length], [1, 0], 'the tab opened goes again, and its group with it');
    assert.deepEqual(context(OPEN_DIFFS_KEY), []);
  } finally { chat.dispose(); }
});

test('a rewind that drops a request still open closes its diff', async () => {
  const { ui, panel, conversation, chat, context } = setup();
  try {
    panel.fromPage({ type: 'ready' });
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'userMessage', text: 'first', at: 1 });
    conversation.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 });
    conversation.emit({ type: 'turnStart', turnId: 't2', at: 3 });
    conversation.emit({ type: 'userMessage', text: 'second', at: 3 });
    conversation.emit({ type: 'permission', requestId: 'r2', request: editRequest('/w/pyproject.toml'), at: 4 });
    await settle();
    assert.equal(ui.diffTabs().length, 1);
    const second = chat.state.items.filter((i) => i.kind === 'user')[1];
    chat.rewindView(second.id, [], '');
    await settle();
    assert.equal(ui.diffTabs().length, 0, 'no tab left with no answers in its title bar');
    assert.deepEqual(context(OPEN_DIFFS_KEY), []);
  } finally { chat.dispose(); }
});

test('a Claude Code request\'s diff is named after the file and Claude Code, with Accept and Reject Proposed Changes; Codex\'s keeps its own', async () => {
  const claude = setup('claude');
  try {
    claude.panel.fromPage({ type: 'ready' });
    claude.conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    claude.conversation.emit({ type: 'permission', requestId: 'r1', request: editRequest('/w/pyproject.toml') });
    await settle();
    const tab = claude.ui.diffTabs()[0];
    assert.equal(tab.label, 'pyproject.toml · Claude Code');
    assert.deepEqual(claude.context(PROPOSED_DIFFS_KEY), [tab.input.modified.path]);
    assert.deepEqual(claude.context('agentTower.chat.grantDiffs'), []);
  } finally { claude.chat.dispose(); }
  for (const engine of ['codex', 'opencode']) {
    const other = setup(engine);
    try {
      other.panel.fromPage({ type: 'ready' });
      other.conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
      other.conversation.emit({ type: 'permission', requestId: 'r1', request: editRequest('/w/pyproject.toml') });
      other.panel.fromPage({ type: 'viewDiff', requestId: 'r1' });
      await settle();
      const tab = other.ui.diffTabs()[0];
      assert.equal(tab.label, 'pyproject.toml (proposed change)', `${engine}: its name as before`);
      assert.deepEqual(other.context(PROPOSED_DIFFS_KEY), [], `${engine}: no Accept or Reject Proposed Changes`);
      /* A Codex request's diff has Allow All Edits in place of Allow in This Project (codex-diff-answer-words.test.js). */
      const granted = engine === 'codex' ? 'agentTower.chat.codexGrantDiffs' : 'agentTower.chat.grantDiffs';
      assert.deepEqual([other.context(granted), other.context(engine === 'codex' ? 'agentTower.chat.grantDiffs' : 'agentTower.chat.codexGrantDiffs')],
        [[tab.input.modified.path], []], `${engine}: Allow Once, ${engine === 'codex' ? 'Allow All Edits' : 'Allow in This Project'} and Deny`);
    } finally { other.chat.dispose(); }
  }
});

test('package.json: Accept and Reject Proposed Changes on a Claude Code request\'s diff, Allow Once and Deny on the others\'', () => {
  const titles = Object.fromEntries(pkg.contributes.commands.map((c) => [c.command, c]));
  assert.deepEqual(['agentTower.chat.acceptProposedDiff', 'agentTower.chat.rejectProposedDiff'].map((id) => [titles[id].title, titles[id].category, titles[id].icon]),
    [['Accept Proposed Changes', 'Agent Tower', '$(check)'], ['Reject Proposed Changes', 'Agent Tower', '$(discard)']], 'as Claude Code\'s own, under Agent Tower\'s category');
  const scheme = `resourceScheme =~ /^${DIFF_SCHEME}$/i`;
  const title = pkg.contributes.menus['editor/title'];
  const whenOf = (list, id) => list.filter((m) => m.command === id).map((m) => m.when);
  for (const id of ['agentTower.chat.acceptProposedDiff', 'agentTower.chat.rejectProposedDiff']) {
    assert.deepEqual(whenOf(title, id), [`${scheme} && resourcePath in ${PROPOSED_DIFFS_KEY}`]);
    assert.deepEqual(whenOf(pkg.contributes.menus.commandPalette, id), ['false'], 'left out of the Command Palette: the diff\'s title bar runs it');
  }
  for (const id of ['agentTower.chat.diffAllowOnce', 'agentTower.chat.diffDeny']) {
    assert.deepEqual(whenOf(title, id), [`${scheme} && resourcePath in ${OPEN_DIFFS_KEY} && resourcePath not in ${PROPOSED_DIFFS_KEY}`]);
  }
  assert.deepEqual(title.filter((m) => /^agentTower\.chat\.(accept|reject)ProposedDiff$/.test(m.command)).map((m) => m.group), ['navigation@-20', 'navigation@-19'],
    'first in the title bar, as the Claude Code panel orders its own (title-order.test.js)');
  /* The two answer the request as Yes and No do. */
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /registerCommand\(`\$\{brand\.prefix\}\.acceptProposedDiff`, \(arg\) => answerDiff\(arg, 'allowOnce'\)\)/);
  assert.match(index, /registerCommand\(`\$\{brand\.prefix\}\.rejectProposedDiff`, \(arg\) => answerDiff\(arg, 'deny'\)\)/);
  /* A tab opening draws the conversation through replay(), the path the tests above take. */
  assert.match(index, /else chat\.replay\(\[\.\.\.\(\(conv\.saved && conv\.saved\.events\) \|\| \[\]\), \.\.\.late\]/);
});

test('a diff of too many changes to review one by one names Accept and Reject Proposed Changes, as Claude Code\'s does', async () => {
  const { vscode, ui, panel, conversation, chat } = setup();
  const status = [];
  try {
    vscode.window.setStatusBarMessage = (text) => { status.push(text); return { dispose() {} }; };
    panel.fromPage({ type: 'ready' });
    const before = Array.from({ length: 2 * MOST_CHANGES + 4 }, (_, i) => `l${i}`).join('\n');
    const after = before.split('\n').map((l, i) => (i % 2 ? l : `${l}!`)).join('\n');
    conversation.emit({ type: 'turnStart', turnId: 't1', at: 1 });
    conversation.emit({ type: 'permission', requestId: 'r1', request: editRequest('/w/big.txt', before, after) });
    await settle();
    vscode.window.activeTextEditor = { document: { uri: ui.diffTabs()[0].input.modified }, selection: { active: { line: 0 } } };
    assert.equal(decideChange(null, true), 'This diff has too many changes to review one by one. Use Accept Proposed Changes or Reject Proposed Changes.');
    assert.equal(status.pop(), 'This diff has too many changes to review one by one. Use Accept Proposed Changes or Reject Proposed Changes.');
  } finally { chat.dispose(); }
});
