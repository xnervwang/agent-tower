// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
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
/* Where a file is in the order the chat page loads its files (src/ui/page-files.js). */
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();

const SESSION = '7c1d2e3f-0000-4000-8000-0000000000a1';
const PICK = { type: 'object', properties: { pick: { type: 'string', title: 'Pick', description: 'Which one?', enum: ['a', 'b'] } }, required: ['pick'] };
const begin = [{ type: 'turnStart', turnId: 't1', at: 10 }, { type: 'userMessage', text: 'go', at: 10 }];
const nonBlocking = { type: 'question', requestId: 'q1', message: 'Which one?', schema: PICK, blocking: false, autoResolveMs: 30000, at: 20 };
const mcpApproval = { type: 'question', requestId: 'q2', message: 'docs: Allow the docs server to run search?', schema: { type: 'object', properties: {} },
  approval: { tool: 'mcp__docs__search' }, at: 30 };
const plain = { type: 'question', requestId: 'q3', message: 'Which one?', schema: PICK, at: 40 };
const headAt = (events) => vm.head(vm.reduceAll(events, vm.initialState(), 10));

/* ---------- the view model ---------- */

test('a question the agent answers by itself is drawn and can be answered, and waits for the user until it is settled, as Codex\'s page says', () => {
  const s = vm.reduceAll([...begin, nonBlocking], vm.initialState(), 10);
  const q = s.items.find((it) => it.kind === 'question');
  assert.equal(q.blocking, false);
  assert.equal(q.autoResolveMs, 30000);
  assert.equal(q.decision, null, 'open');
  assert.equal(s.status, 'waiting');
  const h = vm.head(s);
  assert.equal(h.status, 'waiting');
  assert.equal(h.pending, 1, 'it waits on the user');
  assert.equal(h.waitingFor, 'question');
  assert.ok(s.pending.q1, 'still open to an answer');
  const settled = vm.reduce(s, { type: 'questionSettled', requestId: 'q1', action: 'cancel', timedOut: true }, 50);
  assert.equal(settled.items.find((it) => it.kind === 'question').decision, 'dismissed', 'the card folds once the agent settles it');
  assert.equal(settled.status, 'working', 'once the agent answers it itself, the turn goes on');
  assert.equal(vm.head(settled).pending, 0);
  assert.equal(vm.reduce(s, { type: 'questionSettled', requestId: 'q1', action: 'accept' }, 50).items.find((it) => it.kind === 'question').decision, 'answered');
});

test('a question the agent answers by itself counts among the requests that wait, a question before an approval', () => {
  const h = headAt([...begin, nonBlocking, mcpApproval]);
  assert.equal(h.status, 'waiting');
  assert.equal(h.pending, 2);
  assert.equal(h.waitingFor, 'question');
  assert.equal(headAt([...begin, mcpApproval]).waitingFor, 'permission');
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

test('the chime: the question chime for a question, one the agent answers by itself too, and the permission chime for an approval', () => {
  const before = headAt(begin);
  assert.equal(C.chimeKind(before, headAt([...begin, nonBlocking])), 'question');
  assert.equal(C.chimeKind(before, headAt([...begin, nonBlocking]), 'Codex'), 'question', 'on a Codex page, which chimes for the new waits alone');
  assert.equal(C.chimeKind(before, headAt([...begin, mcpApproval])), 'permission');
  assert.equal(C.chimeKind(before, headAt([...begin, plain])), 'question');
});

test('a question read back from a stopped program\'s transcript, which no program waits on, draws its card and leaves the conversation as it was', () => {
  const earlier = { type: 'question', requestId: 'ask:toolu_e1', message: 'Which one?', schema: PICK, blocking: false, earlier: true, at: 20 };
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, earlier], vm.initialState(), 10);
  assert.ok(s.items.some((it) => it.kind === 'question' && it.decision === null), 'its card is drawn');
  assert.equal(vm.head(s).status, 'idle');
  assert.equal(vm.head(s).pending, 0);
});

/* ---------- the session list ---------- */

test("the session list's activity: a question the agent answers itself waits for the user until it is settled, as Codex's panel lists it; an approval waits for that tool", async () => {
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
    assert.equal(manager.snapshot(SESSION).activity, 'waiting', 'its tab, its row and the status bar say it waits for the user while the card is up');
    assert.deepEqual(manager.snapshot(SESSION).waitingFor, { kind: 'question' });
    fire({ type: 'questionSettled', requestId: 'q1', action: 'cancel', timedOut: true });
    assert.equal(manager.snapshot(SESSION).activity, 'working', 'once the agent answers it itself, the turn goes on');
    assert.equal(manager.snapshot(SESSION).waitingFor, undefined);
    fire(mcpApproval);
    assert.equal(manager.snapshot(SESSION).activity, 'waiting');
    assert.deepEqual(manager.snapshot(SESSION).waitingFor, { kind: 'permission', tool: 'mcp__docs__search' });
    fire({ type: 'questionSettled', requestId: 'q2', action: 'accept' });
    assert.equal(manager.snapshot(SESSION).activity, 'working');
    fire(plain);
    assert.deepEqual(manager.snapshot(SESSION).waitingFor, { kind: 'question' });
    fire({ type: 'questionSettled', requestId: 'q3', action: 'accept' });
    fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 200 });
    fire({ type: 'question', requestId: 'ask:toolu_e1', message: 'Which one?', schema: PICK, blocking: false, earlier: true, at: 210 });
    assert.equal(manager.snapshot(SESSION).activity, 'stopped', 'one read back from a stopped program\'s transcript, which no program waits on, does not');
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

test('the line under the log while the turn waits: on a Codex page, Waiting for your answer while a question waits, as Codex\'s page says; hidden otherwise', () => {
  const waiting = (waitingFor) => ({ status: 'waiting', waitingFor });
  assert.deepEqual(P.waitingLine(waiting('question'), 'codex'), { shown: true, text: 'Waiting for your answer' });
  assert.deepEqual(P.waitingLine(headAt([...begin, nonBlocking]), 'codex'), { shown: true, text: 'Waiting for your answer' }, 'one the agent answers by itself too');
  assert.deepEqual(P.waitingLine(waiting('permission'), 'codex'), { shown: false, text: 'Waiting for you to allow or deny a request' });
  assert.deepEqual(P.waitingLine(waiting('question'), 'panel'), { shown: false, text: 'Waiting for your answer' }, 'the other pages keep the line hidden while a card waits');
  assert.equal(P.waitingLine({ status: 'working' }, 'codex'), null, 'a turn that runs has its working line');
  assert.equal(P.waitingLine(headAt([...begin, nonBlocking, { type: 'questionSettled', requestId: 'q1', action: 'cancel', timedOut: true }]), 'codex'), null, 'and so once the question is settled');
  assert.equal(P.waitingLine(null, 'codex'), null);
  assert.match(PAGE, /const wait = r \? null : P\.waitingLine\(head, LOOK\);/, 'the page lays its line out with it');
});


test('the page loads the helpers before its script, and draws approvals and self-answered questions with them', () => {
  assert.ok(pageAt('asks.js') > 0 && pageAt('plan-notes.js') > pageAt('asks.js') && pageAt('chat.js') > pageAt('plan-notes.js'));
  assert.match(PAGE, /const A = window\.ChatAsks;/);
  assert.match(PAGE, /case 'question': \{\n\s+if \(A\.approvalChoices\(item\)\) \{ createApproval\(entry, item\); break; \}/);
  assert.match(PAGE, /case 'question': \{\n\s+if \(entry\.approvalCard\) \{ fillApproval\(entry, item\); break; \}/);
  assert.match(PAGE, /function answer\(entry, decision, opts\) \{\n\s+if \(entry\.approvalCard\) \{ answerApproval\(entry, decision\); return; \}/, 'Allow and Deny answer the question');
  assert.match(PAGE, /e\.item\.kind === 'permission' \|\| e\.approvalCard\) && !e\.item\.decision/, 'the number keys answer an approval card');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'question', requestId: entry\.item\.requestId, action: c\.action, values: c\.values \}\);/);
  assert.match(PAGE, /entry\.el = el\('div', 'permission q-approval'\);/, 'drawn as a permission request');
  assert.match(PAGE, /A\.selfAnswered\(item, AGENT\) \|\| DECISION_WORDS\[item\.decision\]/);
  assert.match(PAGE, /paintSelfAnswer\(entry, item\);/);
  assert.match(CSS, /\.q-self \{\n\s+margin: 0 0 8px;\n\s+font-size: var\(--small\);\n\s+color: var\(--muted\);/);
});

/* ---------- questions left in a reply, answered by the next message ---------- */

const ONE = { type: 'other', kind: 'agentMessage', id: 'questions:m1', title: 'Codex asks: Which database?', status: 'done', text: 'Which database?\n- Postgres\n- SQLite', at: 20 };
const TWO = { type: 'other', kind: 'agentMessage', id: 'questions:m2', title: 'Codex asks 2 questions', status: 'done',
  text: 'Which database?\n- Postgres\n- SQLite\n\nKeep the old tables?\n- Yes\n- No', at: 20 };
const end = { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 30 };
const askOf = (s) => s.items.find((it) => it.kind === 'other' && it.otherKind === 'agentMessage');

test('questions left in a reply wait for the user once the turn is over, with one question chime in place of the end', () => {
  const during = headAt([...begin, ONE]);
  assert.equal(during.asking, 1);
  assert.equal(during.pending, 0, 'the agent is still working');
  assert.equal(during.status, 'working');
  const after = headAt([...begin, ONE, end]);
  assert.equal(after.status, 'idle');
  assert.equal(after.asking, 1);
  assert.equal(after.pending, 1);
  assert.equal(after.waitingFor, 'question');
  assert.equal(C.chimeKind(during, after), 'question', 'the question chime, not the end of the turn');
  assert.equal(C.chimeKind(headAt([...begin]), headAt([...begin, end])), 'done', 'a turn with none ends as before');
  const again = headAt([...begin, ONE, end, { type: 'turnStart', turnId: 't2', at: 40, unsolicited: true }]);
  assert.equal(again.pending, 0, 'a turn the agent starts by itself leaves them open, and does not wait');
  assert.equal(again.asking, 1);
});

test("the user's next message answers them, whether it is a pick or words of their own; another conversation's message does not", () => {
  const s = vm.reduceAll([...begin, TWO, end, { type: 'userMessage', text: 'Which database?: SQLite\nKeep the old tables?: No', at: 50 }], vm.initialState(), 10);
  const ask = askOf(s);
  assert.equal(ask.answered, true);
  assert.equal(ask.answerText, 'Which database?: SQLite\nKeep the old tables?: No');
  assert.equal(ask.answeredAt, 50);
  const h = vm.head(s);
  assert.equal(h.asking, 0);
  assert.equal(h.pending, 0);
  const own = vm.reduceAll([...begin, ONE, end, { type: 'userMessage', text: 'Use MySQL instead', at: 50 }]);
  assert.equal(askOf(own).answered, true, 'words of their own answer it too');
  const peer = vm.reduceAll([...begin, ONE, end, { type: 'userMessage', text: 'hello', synthetic: true, origin: 'peer', at: 50 }]);
  assert.notEqual(askOf(peer).answered, true);
  const again = vm.reduceAll([...begin, ONE, end, { type: 'userMessage', text: 'SQLite', at: 50 }, { ...ONE, at: 60 }]);
  assert.equal(askOf(again).answered, true, 'the same questions sent again stay answered');
  const later = vm.reduceAll([...begin, ONE, end, { type: 'userMessage', text: 'SQLite', at: 50 }, { type: 'turnStart', turnId: 't2', at: 51 },
    { ...ONE, id: 'questions:m9', at: 60 }]);
  assert.equal(later.items.filter((it) => it.otherKind === 'agentMessage' && it.answered !== true).length, 1, 'new questions in a later turn are drawn open');
});

test('the questions are read from the detail the agent gives, or else from its text', () => {
  const item = askOf(vm.reduceAll([...begin, TWO]));
  assert.deepEqual(A.asksOf(item), [{ title: 'Which database?', options: ['Postgres', 'SQLite'] }, { title: 'Keep the old tables?', options: ['Yes', 'No'] }]);
  const detailed = askOf(vm.reduceAll([...begin, { ...ONE, detail: { questions: [{ id: 'db', title: 'Which database?', options: ['Postgres', { label: 'SQLite' }, ''] }, { title: '' }] } }]));
  assert.deepEqual(A.asksOf(detailed), [{ id: 'db', title: 'Which database?', options: ['Postgres', 'SQLite'] }]);
  assert.deepEqual(A.asksOfText('What next?'), [{ title: 'What next?', options: [] }], 'a question with no options');
  assert.deepEqual(A.asksOf({ kind: 'other', otherKind: 'plan', text: 'x\n- y' }), []);
  assert.ok(A.askOpen(item));
  assert.ok(!A.askOpen({ ...item, answered: true }));
});

test('the message a pick sends: the option alone for one question, a line per question answered for several, read back the same', () => {
  const one = A.asksOfText(ONE.text);
  const two = A.asksOfText(TWO.text);
  assert.deepEqual(A.askFields(one), [{ key: 'q0', title: 'Which database?', description: '', required: false, type: 'choice',
    options: [{ value: 'Postgres', label: 'Postgres' }, { value: 'SQLite', label: 'SQLite' }] }]);
  assert.equal(A.askFields(A.asksOfText('What next?'))[0].type, 'text');
  assert.equal(A.askAnswer(one, { q0: 'SQLite' }), 'SQLite');
  assert.equal(A.askAnswer(two, { q0: 'SQLite', q1: 'No' }), 'Which database?: SQLite\nKeep the old tables?: No');
  assert.equal(A.askAnswer(two, { q1: 'No' }), 'Keep the old tables?: No', 'only the questions answered');
  assert.equal(A.askAnswer(two, {}), '');
  assert.deepEqual(A.askPicks(one, 'SQLite'), { q0: 'SQLite' });
  assert.deepEqual(A.askPicks(one, 'Use MySQL instead'), {}, 'words of their own pick nothing');
  assert.deepEqual(A.askPicks(two, 'Which database?: SQLite\nKeep the old tables?: No'), { q0: 'SQLite', q1: 'No' });
});

test('the page draws questions left in a reply as a question card, sends a pick as the next message, and says it waits', () => {
  assert.match(PAGE, /function createOther\(entry, item\) \{\n\s+if \(A\.isAsk\(item\) && A\.asksOf\(item\)\.length\) \{ createAsk\(entry, item\); return; \}/);
  assert.match(PAGE, /function fillOther\(entry, item, prev\) \{\n\s+if \(entry\.ask\) \{ fillAsk\(entry, item\); return; \}/);
  assert.match(PAGE, /questionForm\(entry, entry\.askItem\);/, 'built as an ordinary question is');
  assert.match(PAGE, /const text = A\.askAnswer\(entry\.asks, entry\.values\(\)\);[\s\S]{0,200}api\.postMessage\(\{ type: 'send', text \}\);/);
  assert.match(PAGE, /if \(entry\.oneClick\) entry\.form\.addEventListener\('change', \(\) => sendAsk\(entry\)\);/, 'one pick sends a lone question');
  assert.match(PAGE, /entry\.el\.className = `question q-async\$\{answered \? ' settled tl decision-answered' : ''\}/, 'answered, it shows only the pick');
  assert.match(PAGE, /const asked = !!head && head\.asking > 0 && LOOK === 'panel';\n\s+statusEl\.hidden = !asked;/, 'on every page but Codex\'s');
  assert.match(PAGE, /statusEl\.textContent = 'Waiting for your answer';\n\s+\}\n\s+return;/);
  assert.match(PAGE, /it\.kind === 'other' && it\.otherKind === 'agentMessage' && it\.answered !== true\) continue;/, 'Focus view keeps open ones');
  assert.doesNotMatch(PAGE, /'primary q-send q-submit'|'q-submit q-send'/, 'not the ordinary question\'s Submit, which answers a request');
  assert.match(CSS, /\.question \.perm-actions button\.q-send\.idle \{/);
});

test('a Codex conversation chimes only for its new requests', () => {
  const codex = [{ type: 'ui.agent', engine: 'codex' }, ...begin];
  const form = { type: 'question', requestId: 'f1', message: 'docs: Fill in the form', schema: PICK, server: 'docs', source: 'elicitation', at: 50 };
  const asksApproval = { ...mcpApproval, requestId: 'u1', source: 'requestUserInput', at: 60 };
  const ask = { ...plain, requestId: 'u2', source: 'requestUserInput', at: 70 };
  const cmd = { type: 'permission', requestId: 'p1', request: { tool: 'Bash', title: 'Run ls' }, at: 80 };
  const before = headAt(codex);
  assert.equal(C.chimeKind(before, headAt([...codex, form]), 'Codex'), 'permission', 'an MCP server\'s form chimes as an approval');
  assert.equal(C.chimeKind(before, headAt([...codex, asksApproval]), 'Codex'), 'question', 'requestUserInput asking to approve an MCP tool chimes as a question');
  const asking = headAt([...codex, ask]);
  assert.equal(C.chimeKind(before, asking, 'Codex'), 'question');
  assert.equal(C.chimeKind(asking, headAt([...codex, ask, cmd]), 'Codex'), 'permission', 'a command approval after an open question is the new one');
  assert.equal(C.chimeKind(before, headAt([...begin, { ...form, schema: PICK }])), 'question', 'the other agents as before');
});
