// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The bottom bar as the Claude Code panel has it. The subagent filter (All, Main, one entry per subagent): which rows
 * each choice shows, the entries the menu lists, the words on its pill, how the page's saved state maps to a choice,
 * and how the page wires the menu. The box over the context ring: the agent's account of its context (`context`
 * events) in the head, what the box shows with and without it, and how the page opens it and the Context usage dialog.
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
const kit = require('../../media/kit.js');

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

test('the pill says Agents with the number of subagents, Main, or the chosen subagent', () => {
  const views = [{ childId: 'a', title: 'Review the retry code', status: 'done' }, { childId: 'b', title: 'Second', status: 'running' }];
  assert.equal(C.subagentViewLabel('all', views), 'Agents · 2');
  assert.equal(C.subagentViewLabel('all', [views[0]]), 'Agents · 1');
  assert.equal(C.subagentViewLabel('all', []), 'Agents');
  assert.equal(C.subagentViewLabel('main', views), 'Main');
  assert.equal(C.subagentViewLabel('b', views), 'Second');
  assert.equal(C.subagentViewLabel('gone', views), 'Agents · 2', 'one the list does not have');
  /* With every row shown, the pill on every agent's page still names what it shows: never "All" alone, which reads
     as nothing in particular. */
  assert.doesNotMatch(C.subagentViewLabel('all', views), /^All\b/);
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
  /* The page starts from an older saved state through it; the extension keeps the filter with the conversation, which
     the page tells of each change and takes it from in 'view' (chat/src/host/view-record.js). */
  assert.match(PAGE, /let subView = C\.savedSubagentView\(kept\);/);
  assert.match(PAGE, /subView = v;\n\s*if \(!told\) api\.postMessage\(\{ type: 'setSubView', view: v \}\);/);
  assert.match(PAGE, /subView = 'all';\n\s*api\.postMessage\(\{ type: 'setSubView', view: 'all' \}\);/, 'a subagent missing from the log goes back to All');
  assert.match(PAGE, /if \(typeof m\.sub === 'string' && m\.sub !== subView\) setSubView\(m\.sub, true\);/, 'as the extension keeps it');
  assert.doesNotMatch(PAGE, /keep\(\{ hideSubagents/, 'no second copy in the page\'s saved state');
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
    assert.match(panel.webview.html, /<button id="subBtn" class="pill" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="subMenu" hidden>Agents<\/button>/);
    assert.match(panel.webview.html, /<div id="infoBox" role="dialog" hidden><\/div>\n\s*<div id="subMenu" role="menu" aria-label="Whose messages to show" tabindex="-1" hidden><\/div>/);
  } finally { chat.dispose(); }
  assert.match(PAGE, /const rows = \[row\('all', 'All'\), row\('main', 'Main'\)\];\n\s*if \(subViews\.length\) rows\.push\(el\('div', 'menu-sep'\)\);/);
  assert.match(PAGE, /r\.append\(el\('span', `sub-dot\$\{dot \? ` state-\$\{dot\}` : ''\}`\)\);/);
  assert.match(PAGE, /r\.setAttribute\('role', 'menuitemradio'\);/);
  assert.match(CSS, /#subMenu, #toolsMenu \{[^}]*position: absolute;[^}]*border-radius: 6px;[^}]*background: var\(--at-raised\);/, 'on the raised surface the model popup has too, as the … button\'s menu');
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

/* ---------- the box over the context ring ---------- */

/* What Claude Code's get_context_usage answer gives, as the engine passes it on. */
const CONTEXT = {
  type: 'context', used: 41200, window: 400000, autoCompactAt: 367000,
  categories: [{ label: 'Free space', tokens: 325800, free: true }, { label: 'Autocompact buffer', tokens: 33000 }, { label: 'Messages', tokens: 14500 },
    { label: 'System prompt', tokens: 13200 }, { label: 'Skills', tokens: 9900 }, { label: 'Memory files', tokens: 3600 }],
  memoryFiles: [{ path: '/home/someone/.claude/CLAUDE.md', tokens: 1200 }, { path: '/w/CLAUDE.md', tokens: 2400 }],
};
const BOX = { kfmt: kit.kfmt, pct: kit.pct };
const model = { type: 'ui.model', model: { id: 'claude/claude-opus-5-5', name: 'claude-opus-5-5', contextWindow: 400000 } };
const used = { type: 'usage', input: 2, cacheRead: 30000, cacheWrite: 11200, output: 20, contextUsed: 41222, costUsd: 0.3 };

test("a context event puts the agent's account of its context in the head, and a later one replaces it", () => {
  let s = vm.reduceAll([model, used], vm.initialState(), 1);
  assert.equal(vm.head(s).contextDetail, null, 'none before the agent gives one');
  s = vm.reduce(s, CONTEXT, 2);
  assert.deepEqual(vm.head(s).contextDetail, {
    used: 41200, window: 400000, autoCompactAt: 367000,
    categories: CONTEXT.categories, parts: [], memoryFiles: CONTEXT.memoryFiles, agents: [],
  });
  s = vm.reduce(s, { type: 'context', autoCompactAt: 160000.4, categories: [{ label: 'Messages', tokens: 10 }, { label: '', tokens: 5 }, { label: 'Zero', tokens: 0 }, null, { label: 'Neg', tokens: -3 }],
    memoryFiles: [{ path: 'CLAUDE.md', tokens: 'x' }, { path: '/a/AGENTS.md', tokens: 7 }] }, 3);
  assert.deepEqual(vm.head(s).contextDetail, { used: 0, window: 0, autoCompactAt: 160000, categories: [{ label: 'Messages', tokens: 10 }], parts: [], memoryFiles: [{ path: '/a/AGENTS.md', tokens: 7 }], agents: [] },
    'counts that are not positive numbers and rows without a name are left out');
  assert.equal(vm.head(vm.reduce(s, { type: 'context' }, 4)).contextDetail, null, 'an empty account says nothing');
});

test('a completed compaction leaves only the window the agent counts in and the point where it compacts, and a change of model nothing', () => {
  let s = vm.reduceAll([model, used, CONTEXT], vm.initialState(), 1);
  s = vm.reduce(s, { type: 'compaction', status: 'running' }, 2);
  assert.equal(vm.head(s).contextDetail.categories.length, 6, 'while it runs the account stands');
  s = vm.reduce(s, { type: 'compaction', status: 'completed', summary: 'x' }, 3);
  assert.deepEqual(vm.head(s).contextDetail, { used: 0, window: 400000, autoCompactAt: 367000, categories: [], parts: [], memoryFiles: [], agents: [] });
  s = vm.reduceAll([CONTEXT, { type: 'ui.model', model: { id: 'claude/claude-opus-5-5', name: 'claude-opus-5-5', contextWindow: 400000 } }], s, 4);
  assert.equal(vm.head(s).contextDetail.categories.length, 6, 'the same model again changes nothing');
  s = vm.reduce(s, { type: 'ui.model', model: { id: 'claude/claude-sonnet-5', name: 'claude-sonnet-5', contextWindow: 200000 } }, 5);
  assert.equal(vm.head(s).contextDetail, null);
});

test('with the breakdown the box says what is left until auto-compact and lists the categories and memory files as the panel does', () => {
  const s = vm.reduceAll([model, used, CONTEXT], vm.initialState(), 1);
  const m = C.contextBox({ ...vm.head(s), status: 'idle' }, BOX);
  assert.equal(m.remaining, '89% of context remaining until auto-compact.');
  assert.equal(m.model, 'claude-opus-5-5');
  assert.equal(m.figures, '41.2k / 400.0k tokens (10%)');
  assert.deepEqual(m.rows.map((r) => [r.label, r.tokens, r.pct, r.color, r.free]), [
    ['Free space', '325.8k', '81.5%', -1, true],
    ['Autocompact buffer', '33.0k', '8.3%', 0, false],
    ['Messages', '14.5k', '3.6%', 1, false],
    ['System prompt', '13.2k', '3.3%', 2, false],
    ['Skills', '9.9k', '2.5%', 3, false],
    ['Memory files', '3.6k', '0.9%', 4, false],
  ], 'largest first, free space without a colour');
  assert.deepEqual(m.bar.map((b) => [b.label, b.color]), [['Autocompact buffer', 0], ['Messages', 1], ['System prompt', 2], ['Skills', 3], ['Memory files', 4]], 'the bar leaves free space out');
  assert.equal(Math.round(m.bar[0].width * 100) / 100, 8.25);
  assert.deepEqual(m.memory, [{ path: '/w/CLAUDE.md', full: '/w/CLAUDE.md', tokens: '2.4k' }, { path: '~/.claude/CLAUDE.md', full: '/home/someone/.claude/CLAUDE.md', tokens: '1.2k' }]);
  assert.deepEqual(m.kinds, [], 'the counts by kind of token give way to the categories');
  /* At most five memory files, the largest. */
  const many = Array.from({ length: 7 }, (_, i) => ({ path: `/w/f${i}.md`, tokens: (i + 1) * 100 }));
  assert.deepEqual(C.contextBox({ contextUsed: 10, contextWindow: 100, contextDetail: { memoryFiles: many } }, BOX).memory.map((f) => f.path), ['/w/f6.md', '/w/f5.md', '/w/f4.md', '/w/f3.md', '/w/f2.md']);
});

test('without the breakdown the box shows the count of the window and the counts by kind of token', () => {
  const s = vm.reduceAll([model, used], vm.initialState(), 1);
  const m = C.contextBox(vm.head(s), BOX);
  assert.equal(m.remaining, '90% of context remaining.', 'of the whole window when the agent does not say where it compacts');
  assert.equal(m.figures, '41.2k / 400.0k tokens (10%)');
  assert.deepEqual([m.bar, m.rows, m.memory], [[], [], []]);
  assert.deepEqual(m.kinds, ['Input: 2 tokens', 'Cache read: 30,000 tokens', 'Cache write: 11,200 tokens', 'Output: 20 tokens']);
  /* Before the first reply. */
  const none = C.contextBox(vm.head(vm.reduce(vm.initialState(), model, 1)), BOX);
  assert.equal(none.remaining, 'Context usage shows after the first reply.');
  assert.equal(none.figures, '');
  /* No window known: the count alone. */
  assert.equal(C.contextBox({ contextUsed: 1500 }, BOX).figures, '1.5k tokens');
  /* The agent's own count stands in for one the usage events did not give. */
  const own = C.contextBox({ contextUsed: 0, contextWindow: 0, contextDetail: { used: 41200, window: 400000, autoCompactAt: 367000 } }, BOX);
  assert.equal(own.figures, '41.2k / 400.0k tokens (10%)');
  assert.equal(own.remaining, '89% of context remaining until auto-compact.');
  assert.deepEqual(C.contextBox(null, BOX).rows, []);
});

test('the box over the ring has neither the cost nor Compact now: the Context usage dialog compacts, where the agent has a compact command', () => {
  const box = C.contextBox({ status: 'idle', contextUsed: 100, contextWindow: 1000, costText: '$0.30' }, BOX);
  assert.deepEqual(['cost', 'compact'].filter((k) => k in box), [], 'the box gives neither');
  /* The page asks the agent's command list, and the Context usage dialog compacts as the slash menu would. */
  assert.match(PAGE, /const agentHas = \(name\) => commands\.some\(\(c\) => c && c\.name === name\);/);
  assert.match(PAGE, /const usageCompacts = \(\) => AGENT === 'Claude Code' \|\| agentHas\('compact'\) \|\| caps\.compact === true;/);
  assert.match(PAGE, /function compactFromUsage\(\) \{[\s\S]{0,240}?api\.postMessage\(\{ type: 'send', text: '\/compact' \}\);/);
  assert.match(PAGE, /if \(!ctxBox\.hidden\) fillCtxBox\(\);/, 'a box that is open follows a new command list');
});

test('the ring opens the box on hover and keyboard focus, closes it on leaving and on Esc, opens the Context usage dialog on a click, and never compacts by itself', () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond: () => {} });
  try {
    assert.match(panel.webview.html, /<button id="ring" class="ring tool-btn" type="button" aria-label="Context usage" aria-haspopup="dialog" aria-expanded="false" aria-controls="ctxBox">/);
    assert.match(panel.webview.html, /<div id="ctxBox" role="dialog" aria-label="Context usage" hidden><\/div>/);
  } finally { chat.dispose(); }
  assert.match(PAGE, /ring\.addEventListener\('mouseenter', \(\) => \{\n\s*if \(AGENT !== 'Codex'\) \{ openCtxBox\(false\); return; \}/);
  assert.match(PAGE, /ring\.addEventListener\('focus', \(\) => \{ if \(!ctxRefocus && ring\.matches\(':focus-visible'\)\) openCtxBox\(false\); \}\);/);
  assert.match(PAGE, /ctxBox\.addEventListener\('mouseleave', leaveCtxBox\);\n\s*ctxBox\.addEventListener\('focusout', leaveCtxBox\);/);
  assert.match(PAGE, /if \(ctxPinned \|\| ring\.matches\(':hover'\) \|\| ctxBox\.matches\(':hover'\) \|\| ctxBox\.contains\(a\)/);
  /* A click opens the Context usage dialog, which alone compacts; without it the click pins the box, or closes the one
     it pinned. */
  const click = /ring\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n  \}\);/.exec(PAGE)[1];
  assert.match(click, /if \(usage\) \{ openUsage\(e\.detail === 0 \|\| ring\.matches\(':focus-visible'\) \? ring : null\); return; \}/,
    'from the keyboard the focus comes back to the ring');
  assert.match(click, /openCtxBox\(true\);/);
  assert.doesNotMatch(click, /\/compact|postMessage|\.click\(\)/);
  assert.match(PAGE, /box: !infoBox\.hidden \|\| bgEl\.open \|\| !subMenu\.hidden \|\| !ctxBox\.hidden/, 'Esc closes it before it stops a turn');
  assert.match(PAGE, /if \(!ctxBox\.hidden && !ctxBox\.contains\(e\.target\) && !ring\.contains\(e\.target\)\) closeCtxBox\(\);/);
  assert.doesNotMatch(PAGE, /ring\.title =/, 'no native tooltip under the box');
  assert.match(PAGE, /ring\.setAttribute\('aria-label', AGENT !== 'Codex' && CU \? CU\.ringName\(pct, usageCompacts\(\)\) : pct == null \? 'Context usage' : AGENT === 'Codex'\n[^\n]*\n\s*: `\$\{pct\}% of the context window used\. Context usage`\);/);
  assert.match(PAGE, /if \(!ctxBox\.hidden\) \{ fillCtxBox\(\); placeCtxBox\(\); \}/, 'an open box follows each new head');
});

test("the box's look takes every colour from the theme", () => {
  const block = (sel) => {
    const i = CSS.indexOf(`${sel} {`);
    assert.ok(i >= 0, sel);
    return CSS.slice(i, CSS.indexOf('}', i) + 1);
  };
  for (const sel of ['#ctxBox', '.ctx-bar', '.ctx-sw', '#subMenu, #toolsMenu', '.menu-sep', '.sub-dot']) assert.doesNotMatch(block(sel), /#[0-9a-f]{3,8}\b|rgba?\(/i, sel);
  for (let i = 0; i < 6; i++) assert.match(block(`.sw-${i}`), /background: var\(--vscode-charts-(purple|yellow|orange|green|blue|red)\);/);
  assert.match(block('#ctxBox'), /border-radius: 6px;/);
  assert.match(block('#ctxBox'), /padding: 8px 12px;/);
});

test("a context event from the conversation reaches the page's head", async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await new Promise((r) => setTimeout(r, 20));
    conversation.emit(CONTEXT);
    await new Promise((r) => setTimeout(r, 60));
    const heads = panel.posted.filter((m) => (m.type === 'update' || m.type === 'reset') && m.head).map((m) => m.head);
    assert.equal(heads.pop().contextDetail.autoCompactAt, 367000);
  } finally { chat.dispose(); }
});

test("an empty Claude Code or OpenCode page says the Claude Code panel's words under its mark; a Codex one a line naming Codex", () => {
  const words = (engine) => {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = createFakeConversation({ turns: [] });
    conversation.engine = engine;
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
    try { return (/<div id="welcome">.*?<p>(.*?)<\/p>/.exec(panel.webview.html) || /<div id="welcome" hidden>(?!.*<p>)/.exec(panel.webview.html) || [])[1]; } finally { chat.dispose(); }
  };
  assert.equal(words('claude'), 'What to do first? Ask about this codebase or we can start writing code.');
  assert.equal(words('opencode'), 'What to do first? Ask about this codebase or we can start writing code.');
  assert.equal(words('codex'), 'Ask Codex about this project, or tell it what to change.', 'a line of the same kind, under its mark');
});
