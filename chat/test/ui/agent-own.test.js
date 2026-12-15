// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for what the view model keeps of an agent's own events and of the synthetic messages worth a line: `other`
 * events as rows replaced by id, a whole turn's diff, a hook's feedback and a notice about work left running as folded
 * asides, a scheduled wake-up's message, the choices a permission request offers, a command left running past its
 * turn, and a Codex plan update's explanation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model.js');

const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const run = (events, s = codex()) => vm.reduceAll(events, s, 1000);
const ofKind = (s, kind) => s.items.filter((it) => it.kind === kind);

test('an other event is one row, and a later one with the same id takes its place', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'other', kind: 'item/autoApprovalReview/started', title: 'Auto-review of git push', id: 'autoReview:r1', status: 'running', at: 2 },
    { type: 'other', kind: 'warning', title: 'Hook timeout was cut to 3 seconds', text: 'full warning', at: 3 },
    { type: 'other', kind: 'item/autoApprovalReview/completed', title: 'Auto-review of git push: denied, high risk', id: 'autoReview:r1', status: 'failed',
      text: 'It pushes to a shared branch.', detail: { review: { status: 'denied' } }, at: 4 },
  ]);
  const rows = ofKind(s, 'other');
  assert.equal(rows.length, 2);
  const [review, warning] = rows;
  assert.equal(review.otherKind, 'item/autoApprovalReview/completed');
  assert.equal(review.title, 'Auto-review of git push: denied, high risk');
  assert.equal(review.state, 'error', 'failed is drawn as a failed row');
  assert.equal(review.text, 'It pushes to a shared branch.');
  assert.match(review.detail, /"status": "denied"/, 'detail is shown as JSON');
  assert.equal(review.at, 2, 'the row keeps the time it was first seen');
  assert.equal(review.doneAt, 4);
  assert.equal(review.turn, 't1');
  assert.equal(warning.state, 'done', 'no status reads as done');
  assert.equal(warning.detail, '');
  assert.ok(s.items.indexOf(review) < s.items.indexOf(warning), 'the replaced row stays where it was');
});

test("an other row still running when its turn ends is closed with the turn: done, or stopped when the turn was", () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'other', kind: 'model/safetyBuffering/updated', title: 'Codex holds the reply for a safety check', id: 'buffering:t1', status: 'running', at: 2 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5 },
    { type: 'turnStart', turnId: 't2', at: 6 },
    { type: 'other', kind: 'enteredReviewMode', title: 'Code review: current changes', id: 'review:x', status: 'running', at: 7 },
    { type: 'turnEnd', turnId: 't2', reason: 'aborted', at: 9 },
  ]);
  const [held, review] = ofKind(s, 'other');
  assert.equal(held.state, 'done');
  assert.equal(held.doneAt, 5);
  assert.equal(review.state, 'aborted');
});

test("a whole turn's diff carries the change an edit row draws, file by file", () => {
  const diff = [
    'diff --git a/note.txt b/note.txt', 'index 1..2 100644', '--- a/note.txt', '+++ b/note.txt', '@@ -1 +1,2 @@', ' a', '+b',
    'diff --git a/x.js b/x.js', '--- a/x.js', '+++ b/x.js', '@@ -3 +3 @@', '-old', '+new',
  ].join('\n');
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 2 files (+2 -1)', id: 'diff:t1', status: 'done', text: diff,
      detail: { files: [{ path: 'note.txt', added: 1, removed: 0 }, { path: 'x.js', added: 1, removed: 1 }] }, at: 2 },
    { type: 'other', kind: 'turn/diff/updated', title: 'Changed 2 files (+2 -1)', id: 'diff:t1', status: 'done', text: diff, at: 3 },
  ]);
  const rows = ofKind(s, 'other');
  assert.equal(rows.length, 1, 'the second update replaces the first');
  const { change } = rows[0];
  assert.equal(change.kind, 'patch');
  assert.equal(change.added, 2);
  assert.equal(change.removed, 1);
  assert.deepEqual(change.rows.filter((r) => r.k === 'f').map((r) => r.t), ['note.txt', 'x.js']);
});

test("a hook's feedback and an Agent Tower notice are folded asides that leave whose turn it is alone; other synthetic text is dropped", () => {
  let s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'do it', at: 1 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2 },
    { type: 'userMessage', text: 'Stop hook: the tests still fail.\nRun them again.', synthetic: true, hook: true, at: 3 },
    { type: 'turnStart', turnId: 't2', at: 3 },
  ]);
  const [hook] = ofKind(s, 'aside');
  assert.deepEqual({ label: hook.label, text: hook.text, turn: hook.turn }, { label: 'Hook feedback', text: 'Stop hook: the tests still fail.\nRun them again.', turn: 't2' });
  assert.equal(s.turnBy, '', 'the turn it starts is not the user\'s');
  assert.equal(ofKind(s, 'notice').length, 0, 'the aside explains the turn, so no line says the agent started it');
  s = run([
    { type: 'userMessage', text: 'Agent Tower notice, not a message from the user:\nThe command `make` you left running has ended.', synthetic: true, at: 4 },
    { type: 'userMessage', text: '<work-plan>row 1</work-plan>', synthetic: true, at: 4 },
  ], s);
  const asides = ofKind(s, 'aside');
  assert.equal(asides.length, 2);
  assert.equal(asides[1].label, 'Agent Tower notice');
  assert.equal(asides[1].text, 'The command `make` you left running has ended.');
  assert.equal(ofKind(s, 'user').length, 1);
  assert.equal(s.queued.length, 0);
});

test("a scheduled wake-up's message is a user row marked as one, with the prompt as its text, and its turn ends without a chime unless the user wrote in it", () => {
  const prefix = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\n';
  const s = run([
    { type: 'userMessage', text: `${prefix}Check the build again.`, at: 1 },
    { type: 'turnStart', turnId: 't1', at: 1 },
  ]);
  const [user] = ofKind(s, 'user');
  assert.equal(user.wakeup, true);
  assert.equal(user.text, 'Check the build again.');
  assert.equal(s.turnBy, 'message');
  assert.equal(vm.head(s).byMessage, true, 'its reply does not chime');
  const mixed = run([
    { type: 'userMessage', text: `${prefix}Check the build again.`, at: 1 },
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'Also run the tests.', at: 2 },
  ]);
  assert.equal(vm.head(mixed).byMessage, false, 'one the user also wrote in chimes');
  const typed = run([{ type: 'userMessage', text: 'Wake-up set in this conversation: no', at: 1 }]);
  assert.equal(ofKind(typed, 'user')[0].wakeup, undefined);
});

test('a permission request keeps the choices the agent offers, and the settled one names the choice taken', () => {
  const choices = [
    { id: 'accept', label: 'Yes' },
    { id: 'acceptWithExecpolicyAmendment', label: "Yes, and don't ask again for commands that start with git status", description: 'Codex adds this rule to its own settings' },
    { id: 'decline', label: 'No, and let Codex carry on' },
    { id: 'cancel', label: 'No, and stop the turn' },
  ];
  let s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'shell', summary: 'git status', command: 'git status', cwd: '/w', choices } },
  ]);
  const [asked] = ofKind(s, 'permission');
  assert.deepEqual(asked.request.choices, choices);
  assert.equal(asked.request.cwd, '/w');
  s = run([{ type: 'permissionSettled', requestId: 'p1', decision: 'allowSession', choice: 'acceptWithExecpolicyAmendment' }], s);
  const [settled] = ofKind(s, 'permission');
  assert.equal(settled.decision, 'allowSession');
  assert.equal(settled.choice, 'acceptWithExecpolicyAmendment');
});

test('a command the agent left running past the end of its turn keeps running until its result comes', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'exec_command', input: { command: 'sleep 60' }, at: 2 },
    { type: 'toolCall', id: 'c2', name: 'exec_command', input: { command: 'ls' }, at: 2 },
    { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'running', at: 3 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 4 },
  ]);
  const [left, cut] = ofKind(s, 'tool');
  assert.equal(left.state, 'running');
  assert.equal(cut.state, 'aborted');
  const after = run([{ type: 'toolResult', id: 'c1', content: 'done', isError: false, at: 9 }, { type: 'background', id: 'c1', kind: 'shell', title: 'sleep 60', status: 'done', at: 9 }], s);
  assert.equal(ofKind(after, 'tool')[0].state, 'done');
});

test("Codex's plan update shows its explanation under the list; another agent's todo result does not", () => {
  const events = [
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'toolCall', id: 'u1', name: 'todowrite', input: { todos: [{ content: 'Write the test', status: 'in_progress' }] }, at: 2 },
    { type: 'toolResult', id: 'u1', content: 'Starting with the failing test.', isError: false, at: 3 },
  ];
  assert.equal(ofKind(run(events), 'tool')[0].explanation, 'Starting with the failing test.');
  const opencode = vm.reduceAll(events, vm.initialState(), 1000);
  assert.equal(ofKind(opencode, 'tool')[0].explanation, undefined);
});

test('a turn Codex starts by itself for its goal has no line of its own, as on Codex\'s panel', () => {
  const s = run([{ type: 'turnStart', turnId: 't1', at: 1, unsolicited: true }]);
  assert.deepEqual(ofKind(s, 'notice'), []);
});

/* ---------- the page: media/agent-own.js and how media/chat.js uses it ---------- */

const fs = require('fs');
const path = require('path');
const O = require('../../media/agent-own.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');

test("an other row's name and line come from its title, a message of its own under a name that says what it is", () => {
  assert.deepEqual(O.otherHead({ otherKind: 'exitedReviewMode', title: 'Code review: current changes' }), { name: 'Code review', summary: 'current changes', warn: false });
  assert.deepEqual(O.otherHead({ otherKind: 'hook/completed', title: 'Pre tool use hook blocked: rm is not allowed' }), { name: 'Pre tool use hook blocked', summary: 'rm is not allowed', warn: false });
  assert.deepEqual(O.otherHead({ otherKind: 'warning', title: 'Hook timeout: cut to 3 s' }), { name: 'Warning', summary: 'Hook timeout: cut to 3 s', warn: true });
  assert.deepEqual(O.otherHead({ otherKind: 'turn/diff/updated', title: 'Changed 2 files (+2 -1)', change: { rows: [] } }), { name: 'Changed 2 files', summary: '', warn: false },
    'the counts are left to the change label');
  assert.deepEqual(O.otherHead({ otherKind: 'worktreeInit', title: 'Worktree init' }), { name: 'Worktree init', summary: '', warn: false });
  const long = `${'x'.repeat(60)}: rest`;
  assert.equal(O.otherHead({ otherKind: 'k', title: long }).name, long, 'a long first part is no name');
  assert.ok(O.otherMarkdown({ otherKind: 'plan' }) && O.otherMarkdown({ otherKind: 'agentMessage' }) && !O.otherMarkdown({ otherKind: 'hook/completed' }));
  assert.ok(O.otherOpens({ otherKind: 'plan', text: '1. a' }), 'a proposed plan is open from the start');
  assert.ok(!O.otherOpens({ otherKind: 'plan', text: '' }) && !O.otherOpens({ otherKind: 'turn/diff/updated', text: 'd' }));
  assert.ok(O.otherHasBody({ detail: '{}' }) && !O.otherHasBody({ title: 'x' }));
  assert.ok(!O.otherHasBody({ title: 'Hook timeout was cut', text: ' Hook timeout was cut\n' }), 'a text that only repeats the title opens to nothing');
  assert.equal(O.otherDetail({ detail: '{"files":[]}', change: { rows: [] } }), '', "a turn's diff shows its change, not its file list again");
});

test('the answers a request offers are taken in order, at most nine and each once, and a settled one is named by its label', () => {
  const req = { choices: [{ id: 'accept', label: 'Yes' }, { id: 'accept', label: 'again' }, { id: '', label: 'no id' }, { id: 'cancel', label: 'No, and stop the turn', description: 'stops it' }] };
  assert.deepEqual(O.choicesOf(req), [{ id: 'accept', label: 'Yes', description: '' }, { id: 'cancel', label: 'No, and stop the turn', description: 'stops it' }]);
  assert.equal(O.choicesOf({ choices: [] }), null);
  assert.equal(O.choicesOf({}), null, 'without choices the common three stay');
  assert.equal(O.choicesOf({ choices: Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, label: `C${i}` })) }).length, O.MAX_CHOICES);
  assert.equal(O.choiceWords(req, 'cancel'), 'No, and stop the turn');
  assert.equal(O.choiceWords(req, undefined), '');
  assert.equal(O.asideLine({ label: 'Hook feedback', text: '\n  Tests fail.\nRun again.' }), 'Hook feedback: Tests fail.');
});

test('the page draws other and aside rows, offered answers, a wake-up badge and a plan explanation with the helpers', () => {
  assert.match(PANEL, /<script src="\$\{media\('agent-own\.js'\)\}"><\/script>\n(?:<script src="\$\{media\('[\w-]+\.js'\)\}"><\/script>\n)*<script src="\$\{media\('chat\.js'\)\}"><\/script>/, 'loaded before the page script');
  assert.match(PAGE, /case 'other':\n\s+createOther\(entry, item\);/);
  assert.match(PAGE, /case 'other':\n\s+fillOther\(entry, item, prev\);/);
  assert.match(PAGE, /case 'aside':\n\s+fillAside\(entry, item\);/);
  assert.match(PAGE, /paintChoices\(entry, req\);\n\s+for \(const b of entry\.decide\) \{/);
  assert.match(PAGE, /O\.choiceWords\(req, item\.choice\) \|\| DECISION_WORDS\[item\.decision\]/);
  assert.match(PAGE, /const pressed = entry && entry\.decide\.find\(\(b\) => b\.dataset\.key === e\.key/, 'the keys press the button they are written on');
  assert.match(PAGE, /paintWakeup\(entry, item\);/);
  assert.match(PAGE, /item\.kind !== 'other' && item\.kind !== 'aside'\) turnLast\.set/, 'a row after the reply leaves the reply its figures');
  assert.match(CSS, /\.wake-badge \{/);
  assert.match(CSS, /\.tool\.other\.other-warn::before \{\n\s+background: var\(--vscode-editorWarning-foreground\);/);
});

test('the panel passes on an answer the open request offers, and no other', async () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  const responses = [];
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: (id, d) => { responses.push([id, d]); } });
  try {
    chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1 });
    chat.dispatch({ type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'shell', summary: 'ls', command: 'ls', choices: [{ id: 'accept', label: 'Yes' }, { id: 'cancel', label: 'No, and stop the turn' }] } });
    panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'acceptForSession' });
    panel.fromPage({ type: 'permission', requestId: 'p2', decision: 'cancel' });
    panel.fromPage({ type: 'permission', requestId: 'p1', decision: 'cancel' });
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(responses, [['p1', 'cancel']]);
  } finally { chat.dispose(); }
});

test("the page's style sheet closes every rule it opens, so no rule swallows the ones after it", () => {
  const plain = CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
  let depth = 0;
  for (const ch of plain) {
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; assert.ok(depth >= 0, 'a closing brace with no rule open'); }
  }
  assert.equal(depth, 0);
});

test('a supervisor notice is a folded line of the program\'s naming who sent it, a hand-off a message of the conversation that handed it on, and the turn either starts is not the user\'s', () => {
  const notice = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
    + '- "Fix the parser" (ses_1) finished its turn.\nRead one with the supervisor skill\'s steward-peek.py only if you need its latest reply.';
  const s = run([
    { type: 'userMessage', text: notice, at: 1 },
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'text', delta: '-', at: 2 },
  ]);
  const [aside] = ofKind(s, 'aside');
  assert.deepEqual({ label: aside.label, first: aside.text.split('\n')[0] }, { label: 'Supervisor notice from Agent Tower', first: '"Fix the parser" (ses_1) finished its turn.' });
  assert.deepEqual([aside.system, aside.raw], [true, notice], 'drawn as the program\'s line, opening to the notice as it came');
  assert.equal(ofKind(s, 'user').length, 0, 'it is not drawn as one of your messages');
  assert.equal(s.turnBy, 'message', 'the turn it starts is not the user\'s');
  const handoff = 'Handoff from "Night desk" (opencode:ses_2), passed on by Agent Tower. It is not a message from the user: that conversation thinks '
    + 'what follows belongs elsewhere and hands it to you. What it wrote:\nPlease look at the build.';
  const hs = run([{ type: 'userMessage', text: handoff, at: 1 }]);
  const [h] = ofKind(hs, 'user');
  assert.deepEqual([h.text, h.sender, ofKind(hs, 'aside').length], ['Please look at the build.', { sourceId: 'opencode', sessionId: 'ses_2', title: 'Night desk', handoff: true }, 0],
    'a hand-off is what its conversation wrote, as a message of that conversation');
  assert.equal(hs.loose.by, 'message', 'and the turn it starts is not the user\'s');
  const uuid = '0a0b0c0d-1111-4222-8333-444455556666';
  assert.deepEqual(vm.handoffOf(`Handoff from a conversation you lead (${uuid.toUpperCase()}), passed on by Agent Tower. What it wrote:\nHi`).sender,
    { sourceId: 'claude-code', sessionId: uuid, title: '', handoff: true }, 'a Claude Code conversation is named by its session id');
  assert.equal(vm.handoffOf('Handoff from "Night desk" (opencode:ses_2), passed on by Agent Tower.'), null, 'without what it wrote, no hand-off to show');
  const typed = run([{ type: 'userMessage', text: 'Supervisor notices are noisy today', at: 1 }]);
  assert.deepEqual([ofKind(typed, 'aside').length, ofKind(typed, 'user').length], [0, 1], 'a message that only mentions notices stays yours');
});

test('what the agent says after a Stop hook sent it on is another reply, and the hook\'s words are not drawn', () => {
  const s = run([
    { type: 'turnStart', turnId: 't1', at: 1 },
    { type: 'userMessage', text: 'reply with t2', at: 1 },
    { type: 'text', delta: 't2', at: 2 },
    { type: 'userMessage', text: 'Stop hook feedback: this conversation keeps no work plan.', synthetic: true, hook: true, origin: 'stop-hook', at: 3 },
    { type: 'text', delta: '\n\nNothing to track here.', at: 4 },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 5 },
  ]);
  assert.deepEqual(ofKind(s, 'text').map((t) => t.text), ['t2', 'Nothing to track here.']);
  assert.equal(ofKind(s, 'aside').length, 0);
  const one = run([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'text', delta: 'a', at: 2 }, { type: 'text', delta: '\n\nb', at: 3 }]);
  assert.deepEqual(ofKind(one, 'text').map((t) => t.text), ['a\n\nb'], 'without the hook the text goes on in the same reply');
});
