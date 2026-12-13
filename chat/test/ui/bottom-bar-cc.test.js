// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bottom bar's subagent filter as the Claude Code panel has it (All, Main, one entry per subagent): which rows each
 * choice shows, the entries the menu lists, the words on its pill, how the page's saved state maps to a choice, and
 * how the page wires the menu.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

/* A Claude Code turn: a reply, an Agent call that starts a subagent with a shell call and a request of its own, a
   second subagent with no call known (as Codex reports one), and the conversation's own edit. */
function claudeTurn() {
  return vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: 10 },
    { type: 'userMessage', text: 'look around', at: 10 },
    { type: 'text', delta: 'I will ask a helper.' },
    { type: 'toolCall', id: 'toolu_a', name: 'Agent', input: { description: 'Review the retry code', prompt: 'Review it' }, at: 11 },
    { type: 'subagent', childId: 'toolu_a', title: 'Review the retry code', status: 'running', toolId: 'toolu_a' },
    { type: 'subagent', childId: 'toolu_a', title: 'Review the retry code', status: 'running', toolId: 'toolu_a', event: { type: 'text', delta: 'Reading.' } },
    { type: 'toolCall', id: 'toolu_b', name: 'Bash', input: { command: 'ls' }, at: 12, subagent: { childId: 'toolu_a', title: 'Review the retry code' } },
    { type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'Bash', summary: 'rm -rf build', command: 'rm -rf build' }, subagent: { childId: 'toolu_a', title: 'Review the retry code' } },
    { type: 'subagent', childId: 'thr_2', title: 'Second helper', status: 'running' },
    { type: 'toolCall', id: 'toolu_c', name: 'Edit', input: { file_path: '/w/a.js', old_string: 'a', new_string: 'b' }, at: 13 },
  ], vm.initialState(), 14);
}
const byKind = (s, pick) => s.items.filter(pick);

test('each row belongs to the conversation or to one subagent: its card, the call that started it, and what it did', () => {
  const s = claudeTurn();
  const owners = s.items.map((it) => [it.kind, it.name || it.title || it.text || '', C.subagentOwner(it)]);
  assert.deepEqual(owners.filter((o) => o[2]).map((o) => o[2]), ['toolu_a', 'toolu_a', 'toolu_a', 'thr_2']);
  const call = byKind(s, (it) => it.kind === 'tool' && it.name === 'Agent')[0];
  assert.equal(C.subagentOwner(call), 'toolu_a', "the parent's call, whose card shows the subagent's progress");
  assert.equal(C.subagentOwner(byKind(s, (it) => it.kind === 'tool' && it.name === 'Edit')[0]), '', "the conversation's own call");
  assert.equal(C.subagentOwner(byKind(s, (it) => it.kind === 'user')[0]), '');
  assert.equal(C.subagentOwner(null), '');
});

test('the menu lists each subagent once, in the order it first shows, with the title and status of its card', () => {
  let s = claudeTurn();
  assert.deepEqual(C.subagentViews(s.items), [
    { childId: 'toolu_a', title: 'Review the retry code', status: 'running' },
    { childId: 'thr_2', title: 'Second helper', status: 'running' },
  ]);
  /* A subagent that ended stays in the list, as long as the log has its rows. */
  s = vm.reduceAll([
    { type: 'toolResult', id: 'toolu_a', content: 'done', isError: false, at: 20 },
    { type: 'subagent', childId: 'toolu_a', title: 'Review the retry code', status: 'done', toolId: 'toolu_a' },
    { type: 'subagent', childId: 'thr_2', title: 'Second helper', status: 'failed', error: 'boom' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 21 },
  ], s, 21);
  assert.deepEqual(C.subagentViews(s.items).map((v) => [v.childId, v.status]), [['toolu_a', 'done'], ['thr_2', 'failed']]);
  assert.deepEqual(C.subagentViews([]), []);
  assert.deepEqual(C.subagentViews(undefined), []);
});

test('two subagents with one title are told apart by a number, and one without a title is a Subagent', () => {
  const items = [
    { kind: 'subagent', childId: 'a', title: 'Explore', status: 'done' },
    { kind: 'subagent', childId: 'b', title: 'Explore', status: 'running' },
    { kind: 'tool', name: 'bash', subagent: { childId: 'c', title: '' } },
  ];
  assert.deepEqual(C.subagentViews(items).map((v) => v.title), ['Explore', 'Explore (2)', 'Subagent']);
  /* A row made by the subagent names it but carries no status; the card's status wins whatever the order. */
  assert.deepEqual(C.subagentViews([{ kind: 'tool', name: 'bash', subagent: { childId: 'a', title: 'Explore' } }, { kind: 'subagent', childId: 'a', title: 'Explore', status: 'stopped' }])[0].status, 'stopped');
});

test('All shows every row, Main what the conversation did itself, a subagent only its own rows and the requests still waiting', () => {
  const s = claudeTurn();
  const shown = (view) => s.items.filter((it) => C.subagentShown(it, view)).map((it) => `${it.kind}:${it.name || it.title || it.text || it.requestId || ''}`);
  assert.equal(shown('all').length, s.items.length);
  assert.deepEqual(shown('main'), ['user:look around', 'text:I will ask a helper.', 'tool:Agent', 'permission:p1', 'tool:Edit'],
    "Main leaves the call that started a subagent (folded) and a subagent's request that waits");
  assert.deepEqual(shown('toolu_a'), ['tool:Agent', 'tool:Bash', 'permission:p1'], 'the subagent started by the Agent call');
  assert.deepEqual(shown('thr_2'), ['permission:p1', 'subagent:Second helper'], "a subagent on a card of its own; another one's open request stays");
  /* Once answered, a request shows only with its owner. */
  const answered = { kind: 'permission', requestId: 'p2', decision: 'deny', subagent: { childId: 'toolu_a', title: 'x' } };
  assert.equal(C.subagentShown(answered, 'thr_2'), false);
  assert.equal(C.subagentShown(answered, 'toolu_a'), true);
  assert.equal(C.subagentShown(answered, 'main'), false);
  assert.equal(C.subagentShown({ kind: 'question', requestId: 'q', decision: null }, 'thr_2'), true, "the conversation's own open question");
  assert.equal(C.subagentShown(null, 'thr_2'), true);
});

test('the pill says All with the number of subagents, Main, or the chosen subagent', () => {
  const views = [{ childId: 'a', title: 'Review the retry code', status: 'done' }, { childId: 'b', title: 'Second', status: 'running' }];
  assert.equal(C.subagentViewLabel('all', views), 'All · 2');
  assert.equal(C.subagentViewLabel('all', []), 'All');
  assert.equal(C.subagentViewLabel('main', views), 'Main');
  assert.equal(C.subagentViewLabel('b', views), 'Second');
  assert.equal(C.subagentViewLabel('gone', views), 'All · 2', 'one the list no longer has');
});

test("the saved filter keeps its meaning: hideSubagents true is Main, false or missing is All, subagentView one subagent", () => {
  assert.equal(C.savedSubagentView({ hideSubagents: true }), 'main');
  assert.equal(C.savedSubagentView({ hideSubagents: false }), 'all');
  assert.equal(C.savedSubagentView({}), 'all');
  assert.equal(C.savedSubagentView(null), 'all');
  assert.equal(C.savedSubagentView({ subagentView: 'toolu_a' }), 'toolu_a');
  assert.equal(C.savedSubagentView({ hideSubagents: false, subagentView: 'all' }), 'all');
  assert.equal(C.savedSubagentView({ hideSubagents: true, subagentView: 'toolu_a' }), 'main', 'hideSubagents wins');
  assert.equal(C.savedSubagentView({ subagentView: 7 }), 'all');
  /* The page reads the saved state through it and writes both keys back. */
  assert.match(PAGE, /let subView = C\.savedSubagentView\(kept\);/);
  assert.match(PAGE, /keep\(\{ hideSubagents: v === 'main', subagentView: v \}\);/);
  assert.match(PAGE, /keep\(\{ hideSubagents: false, subagentView: 'all' \}\);/, 'a subagent the log no longer has goes back to All');
});

test('the page hides rows by the choice: Main by sub-hide and sub-fold, a subagent by sub-out on every row it leaves out', () => {
  assert.match(PAGE, /document\.body\.classList\.toggle\('hide-subagents', subView === 'main'\);/);
  assert.match(PAGE, /document\.body\.classList\.toggle\('one-subagent', one\);/);
  assert.match(PAGE, /const out = subView !== 'all' && subView !== 'main' && !C\.subagentShown\(e\.item, subView\);/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('sub-fold', share === 'fold'\);\n\s*markSubOut\(entry\);/, 'each row as it is drawn');
  assert.match(PAGE, /&& !\(b\.contains\('one-subagent'\) && n\.classList\.contains\('sub-out'\)\)/, "a hidden row neither ends a reply's line nor joins it");
  assert.match(CSS, /body\.hide-subagents \.sub-hide \{\s*display: none;/);
  assert.match(CSS, /body\.hide-subagents \.sub-fold \.child \{\s*display: none;/);
  assert.match(CSS, /body\.one-subagent \.sub-out \{\s*display: none;/);
  /* The rail steps over the messages a subagent's entry hides. */
  assert.match(PAGE, /\.filter\(\(e\) => !e\.el\.classList\.contains\('sub-out'\)\)\n\s*\.filter\(\(e\) => e\.item && e\.item\.kind === 'user'/);
});

test("the filter's pill opens a menu like the model popup: All, Main, a line, then each subagent with its card's dot", () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    assert.match(panel.webview.html, /<button id="subBtn" class="pill" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="subMenu" hidden>All<\/button>/);
    assert.match(panel.webview.html, /<div id="infoBox" role="dialog" hidden><\/div>\n\s*<div id="subMenu" role="menu" aria-label="Whose rows to show" tabindex="-1" hidden><\/div>/);
  } finally { chat.dispose(); }
  assert.match(PAGE, /const rows = \[row\('all', 'All'\), row\('main', 'Main'\)\];\n\s*if \(subViews\.length\) rows\.push\(el\('div', 'menu-sep'\)\);/);
  assert.match(PAGE, /r\.append\(el\('span', `sub-dot\$\{dot \? ` state-\$\{dot\}` : ''\}`\)\);/);
  assert.match(PAGE, /r\.setAttribute\('role', 'menuitemradio'\);/);
  assert.match(CSS, /#subMenu \{[^}]*position: absolute;[^}]*border-radius: 6px;[^}]*background: var\(--vscode-editorWidget-background/);
  assert.match(CSS, /\.sub-dot\.state-running \{\s*background: var\(--ok\);/, 'green while it runs, as on its card');
  assert.match(CSS, /\.sub-dot\.state-failed, \.sub-dot\.state-stopped \{\s*background: var\(--fail\);/);
  assert.match(CSS, /#subBtn\.filtered \{/, 'lit while it hides anything');
  /* The pill shows once the log has a subagent; the menu closes on Escape, a click elsewhere, or a pick. */
  assert.match(PAGE, /subBtn\.hidden = !subViews\.length;/);
  assert.match(PAGE, /box: !infoBox\.hidden \|\| bgEl\.open \|\| !subMenu\.hidden/);
  assert.match(PAGE, /if \(!subMenu\.hidden && !subMenu\.contains\(e\.target\) && !subBtn\.contains\(e\.target\)\) closeSubMenu\(false\);/);
  assert.match(PAGE, /closeSubMenu\(true\);\n\s*setSubView\(r\.dataset\.view\);/);
  /* A row the agent map points to that the filter hides shows again under All. */
  assert.match(PAGE, /if \(\(subView === 'main' && entry\.share\) \|\| !C\.subagentShown\(entry\.item, subView\)\) setSubView\('all'\);/);
});
