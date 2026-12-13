// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the ways an agent asks beyond an ordinary question: a question it answers by itself when nobody does
 * (`blocking: false`), and one that asks to approve a tool's call (`approval`), as Codex sends them. The view model,
 * the session list's activity, the panel and the page's logic (media/asks.js) are tested directly; the page's DOM part
 * through its source.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model');
const A = require('../../media/asks.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createSessionManager } = require('../../src/host/session-manager');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

const SESSION = '7c1d2e3f-0000-4000-8000-0000000000a1';
const PICK = { type: 'object', properties: { pick: { type: 'string', title: 'Pick', description: 'Which one?', enum: ['a', 'b'] } }, required: ['pick'] };
const begin = [{ type: 'turnStart', turnId: 't1', at: 10 }, { type: 'userMessage', text: 'go', at: 10 }];
const nonBlocking = { type: 'question', requestId: 'q1', message: 'Which one?', schema: PICK, blocking: false, autoResolveMs: 30000, at: 20 };
const mcpApproval = { type: 'question', requestId: 'q2', message: 'docs: Allow the docs server to run search?', schema: { type: 'object', properties: {} },
  approval: { tool: 'mcp__docs__search' }, at: 30 };
const plain = { type: 'question', requestId: 'q3', message: 'Which one?', schema: PICK, at: 40 };
const headAt = (events) => vm.head(vm.reduceAll(events, vm.initialState(), 10));

/* ---------- the view model ---------- */

test('a question the agent answers by itself is drawn and can be answered, and leaves the conversation working', () => {
  const s = vm.reduceAll([...begin, nonBlocking], vm.initialState(), 10);
  const q = s.items.find((it) => it.kind === 'question');
  assert.equal(q.blocking, false);
  assert.equal(q.autoResolveMs, 30000);
  assert.equal(q.decision, null, 'open');
  assert.equal(s.status, 'working');
  const h = vm.head(s);
  assert.equal(h.status, 'working');
  assert.equal(h.pending, 0, 'nothing waits on the user');
  assert.ok(s.pending.q1, 'still open to an answer');
  const settled = vm.reduce(s, { type: 'questionSettled', requestId: 'q1', action: 'cancel' }, 50);
  assert.equal(settled.items.find((it) => it.kind === 'question').decision, 'dismissed', 'the card folds once the agent settles it');
  assert.equal(settled.status, 'working');
  assert.equal(vm.reduce(s, { type: 'questionSettled', requestId: 'q1', action: 'accept' }, 50).items.find((it) => it.kind === 'question').decision, 'answered');
});

test('beside an ordinary question, one the agent answers by itself does not change what the conversation waits for', () => {
  const h = headAt([...begin, nonBlocking, mcpApproval]);
  assert.equal(h.status, 'waiting');
  assert.equal(h.pending, 1);
  assert.equal(h.waitingFor, 'permission');
  const h2 = headAt([...begin, mcpApproval, plain]);
  assert.equal(h2.pending, 2);
  assert.equal(h2.waitingFor, 'question', 'an ordinary question among them is answered first');
});

test('a question that asks to approve a tool call waits as a permission request does', () => {
  const s = vm.reduceAll([...begin, mcpApproval], vm.initialState(), 10);
  const q = s.items.find((it) => it.kind === 'question');
  assert.deepEqual(q.approval, { tool: 'mcp__docs__search' });
  assert.equal(q.blocking, undefined);
  const h = vm.head(s);
  assert.equal(h.status, 'waiting');
  assert.equal(h.pending, 1);
  assert.equal(h.waitingFor, 'permission');
  const done = vm.reduce(s, { type: 'questionSettled', requestId: 'q2', action: 'decline' }, 60);
  assert.equal(done.items.find((it) => it.kind === 'question').decision, 'dismissed');
  assert.equal(done.status, 'working');
  assert.deepEqual(vm.reduceAll([...begin, { ...mcpApproval, approval: {} }]).items.find((it) => it.kind === 'question').approval, {}, 'one that names no tool');
  assert.equal(vm.reduceAll([...begin, { ...plain, blocking: true, approval: 'x' }]).items.find((it) => it.kind === 'question').approval, undefined);
});

test('the chime: none for a question the agent answers by itself, the permission chime for an approval, the question chime otherwise', () => {
  const before = headAt(begin);
  assert.equal(C.chimeKind(before, headAt([...begin, nonBlocking])), null);
  assert.equal(C.chimeKind(before, headAt([...begin, mcpApproval])), 'permission');
  assert.equal(C.chimeKind(before, headAt([...begin, plain])), 'question');
});

/* ---------- the session list ---------- */

test("the session list's activity: a question the agent answers itself leaves it working, an approval waits for that tool", async () => {
  const listeners = new Set();
  const conv = { on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, dispose() {} };
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const manager = createSessionManager({
    locks: undefined, info: async (id) => ({ id, cwd: '/w', status: 'idle' }), makeConversation: async () => conv, isLooking: () => false, now: () => 5000,
  });
  try {
    assert.equal((await manager.open(SESSION)).ok, true);
    fire({ type: 'turnStart', turnId: 't1', at: 100 });
    fire(nonBlocking);
    assert.equal(manager.snapshot(SESSION).activity, 'working');
    assert.equal(manager.snapshot(SESSION).waitingFor, undefined);
    fire({ type: 'questionSettled', requestId: 'q1', action: 'cancel' });
    assert.equal(manager.snapshot(SESSION).activity, 'working');
    fire(mcpApproval);
    assert.equal(manager.snapshot(SESSION).activity, 'waiting');
    assert.deepEqual(manager.snapshot(SESSION).waitingFor, { kind: 'permission', tool: 'mcp__docs__search' });
    fire({ type: 'questionSettled', requestId: 'q2', action: 'accept' });
    assert.equal(manager.snapshot(SESSION).activity, 'working');
    fire(plain);
    assert.deepEqual(manager.snapshot(SESSION).waitingFor, { kind: 'question' });
  } finally { manager.disposeAll(); }
});

/* ---------- the panel ---------- */

test('the panel passes on Allow as an accepted answer with no fields, and Deny as a declined one', async () => {
  const listeners = new Set();
  const answers = [];
  const conv = {
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, send() {}, abort() {}, setModel: async () => {}, dispose() {},
    respondQuestion(id, answer) { answers.push([id, answer]); return true; },
  };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  try {
    for (const ev of [...begin, mcpApproval, { ...mcpApproval, requestId: 'q4' }]) chat.dispatch(ev);
    panel.fromPage({ type: 'question', requestId: 'q2', action: 'accept', values: {} });
    panel.fromPage({ type: 'question', requestId: 'q4', action: 'decline', values: {} });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(answers, [['q2', { action: 'accept', content: {} }], ['q4', { action: 'decline' }]]);
  } finally { chat.dispose(); }
});

/* ---------- the page's logic ---------- */

test('an approval card names the server and the tool, shows what the server says, and offers Allow and Deny', () => {
  const item = vm.reduceAll([...begin, mcpApproval]).items.find((it) => it.kind === 'question');
  assert.deepEqual(A.mcpTool('mcp__docs__search'), { server: 'docs', tool: 'search' });
  assert.deepEqual(A.mcpTool('mcp__my_srv__read__file'), { server: 'my_srv', tool: 'read__file' });
  assert.equal(A.mcpTool('shell'), null);
  assert.deepEqual(A.approvalTitle(item, false), { label: 'Allow', tool: 'docs', summary: 'to run search?' });
  assert.deepEqual(A.approvalTitle(item, true), { label: 'Permission', tool: 'docs', summary: 'run search' });
  assert.deepEqual(A.approvalTitle({ ...item, approval: {} }, false), { label: 'Allow', tool: 'this MCP tool call?', summary: '' });
  assert.equal(A.approvalMessage(item), 'Allow the docs server to run search?', 'without the server name the agent put in front');
  assert.equal(A.approvalMessage({ ...item, message: 'docs: Allow docs to run search?' }), '', 'nothing that only repeats the title');
  const choices = A.approvalChoices(item);
  assert.deepEqual(choices.map((c) => [c.decision, c.label, c.action]), [['accept', 'Allow', 'accept'], ['decline', 'Deny', 'decline']]);
  assert.equal(A.approvalChoices(vm.reduceAll([...begin, plain]).items.find((it) => it.kind === 'question')), null, 'an ordinary question keeps its form');
  assert.equal(A.approvalResult({ decision: 'answered' }), 'Allowed');
  assert.equal(A.approvalResult({ decision: 'dismissed' }), 'Denied');
  assert.equal(A.approvalResult({ decision: 'cancelled' }), '');
});

test("an approval asked as an input request offers its one choice field's options, and a form with more keeps the form", () => {
  const schema = { type: 'object', properties: { mcp_tool_call_approval_1: { type: 'string', title: 'Approve?', enum: ['Approve Once', 'Approve this Session', 'Deny'] } } };
  const item = vm.reduceAll([...begin, { type: 'question', requestId: 'q5', message: 'Approve?', schema, approval: {} }]).items.find((it) => it.kind === 'question');
  const choices = A.approvalChoices(item);
  assert.deepEqual(choices.map((c) => [c.decision, c.label]), [['pick:0', 'Approve Once'], ['pick:1', 'Approve this Session'], ['pick:2', 'Deny']]);
  assert.deepEqual(choices[1].values, { mcp_tool_call_approval_1: 'Approve this Session' });
  assert.equal(choices[2].action, 'accept');
  const two = { ...schema, properties: { ...schema.properties, note: { type: 'string', title: 'Note' } } };
  assert.equal(A.approvalChoices(vm.reduceAll([...begin, { type: 'question', requestId: 'q6', message: 'x', schema: two, approval: {} }]).items.find((it) => it.kind === 'question')), null);
});

test('a question the agent answers by itself says so, counting down the time it gives', () => {
  const item = { kind: 'question', blocking: false, autoResolveMs: 30000, at: 1000, decision: null };
  assert.equal(A.selfAnswerLine(item, 1000), 'Codex answers this itself in 30s if you do not.');
  assert.equal(A.selfAnswerLine(item, 25500), 'Codex answers this itself in 6s if you do not.');
  assert.equal(A.selfAnswerLine(item, 40000), 'Codex is answering this itself.');
  assert.equal(A.selfAnswerLine({ ...item, autoResolveMs: undefined }, 1000, 'Codex'), 'Codex answers this itself if you do not.');
  assert.equal(A.selfAnswerLine({ ...item, decision: 'dismissed' }, 1000), '');
  assert.equal(A.selfAnswerLine({ kind: 'question', decision: null }, 1000), '', 'an ordinary question says nothing of it');
  assert.equal(A.selfAnswered({ ...item, decision: 'dismissed' }), 'Codex went on without your answer');
  assert.equal(A.selfAnswered({ ...item, decision: 'answered' }), '');
});

/* ---------- the page ---------- */

test('the page loads the helpers before its script, and draws approvals and self-answered questions with them', () => {
  assert.match(PANEL, /<script src="\$\{media\('asks\.js'\)\}"><\/script>\n<script src="\$\{media\('chat\.js'\)\}"><\/script>/);
  assert.match(PAGE, /const A = window\.ChatAsks;/);
  assert.match(PAGE, /case 'question': \{\n\s+if \(A\.approvalChoices\(item\)\) \{ createApproval\(entry, item\); break; \}/);
  assert.match(PAGE, /case 'question': \{\n\s+if \(entry\.approvalCard\) \{ fillApproval\(entry, item\); break; \}/);
  assert.match(PAGE, /function answer\(entry, decision\) \{\n\s+if \(entry\.approvalCard\) \{ answerApproval\(entry, decision\); return; \}/, 'Allow and Deny answer the question');
  assert.match(PAGE, /e\.item\.kind === 'permission' \|\| e\.approvalCard\) && !e\.item\.decision/, 'the number keys answer an approval card');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'question', requestId: entry\.item\.requestId, action: c\.action, values: c\.values \}\);/);
  assert.match(PAGE, /entry\.el = el\('div', 'permission q-approval'\);/, 'drawn as a permission request');
  assert.match(PAGE, /A\.selfAnswered\(item, AGENT\) \|\| DECISION_WORDS\[item\.decision\]/);
  assert.match(PAGE, /paintSelfAnswer\(entry, item\);/);
  assert.match(CSS, /\.q-self \{\n\s+margin: 0 0 8px;\n\s+font-size: var\(--small\);\n\s+color: var\(--muted\);/);
});
