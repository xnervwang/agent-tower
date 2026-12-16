// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Run in background on a call's card, as Claude Code's panel has it on the card's own line: the button asks
 * with `from: 'card'`, the host answers each call with the engine's outcome (src/ui/chat-panel.js), and the card says
 * why a call did not move under its head in the words Focus view says beside its own button (media/focus-view.js
 * NOT_MOVED), keeping the button only after 'failed'. Once a call is answered 'disabled', a card with no answer of its
 * own shows no button (media/chat.js paintCardBg). The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FV = require('../../media/focus-view.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
/* Lets the host's answer come: the fake conversation answers within the same round of promise callbacks. */
const drain = () => new Promise((r) => setImmediate(r));

/* The card's part of the page, run with made-up cards: the page's rows by id (`nodes`), what it posted, and the host's
   messages played to it (hear). */
const FROM = PAGE.indexOf("  /* ---------- Run in background on a call's card ---------- */");
const TO = PAGE.indexOf("\n  /* The reply's last row of text in the same turn", FROM);
function stand() {
  assert.ok(FROM > 0 && TO > FROM, "the page has the card's Run in background");
  const posted = [];
  const listeners = [];
  const window = { FocusView: FV, addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); } };
  const nodes = new Map();
  const el = (tag, cls) => ({ tag, className: cls, textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  const pg = new Function('nodes', 'api', 'window', 'el', `${PAGE.slice(FROM, TO)}\nreturn { paintCardBg, askCardBg };`)(nodes, { postMessage: (m) => posted.push(m) }, window, el);
  const hear = (m) => { for (const fn of listeners) fn({ data: m }); };
  const card = (id, toolId, more = {}) => {
    const head = { next: null, after(k) { this.next = k; } };
    const entry = { item: { id, kind: 'tool', name: 'Bash', toolId, state: 'running', movable: true, ...more }, head, bgBtn: { hidden: true, disabled: false } };
    nodes.set(id, entry);
    pg.paintCardBg(entry);
    return entry;
  };
  /* The row drawn again with a newer item, as the page's fill() does. */
  const update = (entry, more) => { entry.item = { ...entry.item, ...more }; pg.paintCardBg(entry, entry.item); };
  return { posted, listeners, nodes, hear, card, update, click: (entry) => pg.askCardBg(entry) };
}
/* What a card shows: the words under its head, whether its button is hidden, whether it is disabled. */
const look = (e) => [e.bgNote ? e.bgNote.textContent : '', e.bgBtn.hidden, e.bgBtn.disabled];
const answer = (toolId, outcome) => ({ type: 'runInBackground', toolId, outcome });

test("the card's words are Focus view's, the three the Claude Code panel says", () => {
  assert.deepEqual(FV.NOT_MOVED, {
    notFound: 'Couldn’t move this to the background. It may have just finished or already be running in the background.',
    disabled: 'Moving to the background is turned off for this session.',
    failed: 'Couldn’t move this to the background. Try again.',
  });
});

test('a click asks for its call from the card and waits; the answer for its call says why under the head until the call ends', () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_a1');
  assert.deepEqual(look(a), ['', false, false], 'a call that can move offers the button and says nothing');
  assert.equal(a.head.next, a.bgNote, 'its line for the words comes right after the head');
  assert.deepEqual([a.bgNote.tag, a.bgNote.className, a.bgNote.attrs.role], ['div', 'tool-bg-note focus-bg-note', 'status'], "in Focus view's grey, read out when words come");
  s.click(a);
  assert.deepEqual(s.posted, [{ type: 'runInBackground', toolId: 'toolu_card_a1', from: 'card' }]);
  assert.deepEqual(look(a), ['', false, true], 'the button waits for the answer');
  s.click(a);
  assert.equal(s.posted.length, 1, 'a click while it waits asks nothing');
  s.update(a, { output: 'line 1' });
  assert.deepEqual(look(a), ['', false, true], 'output coming in keeps it waiting');
  s.hear(answer('toolu_card_other', 'notFound'));
  assert.deepEqual(look(a), ['', false, true], "another call's answer changes nothing");
  s.hear(answer('toolu_card_a1', 'notFound'));
  assert.deepEqual(look(a), [FV.NOT_MOVED.notFound, true, false], 'not found: the words, and the button goes');
  s.update(a, { output: 'line 2' });
  assert.deepEqual(look(a), [FV.NOT_MOVED.notFound, true, false], 'the words stay while the call runs');
  s.update(a, { state: 'done' });
  assert.deepEqual(look(a), ['', true, false], 'once the call ends, the words go with the button');
});

test("after 'failed' the button stays to try again; a call that moved loses it and says nothing", () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_a2');
  s.click(a);
  s.hear(answer('toolu_card_a2', 'failed'));
  assert.deepEqual(look(a), [FV.NOT_MOVED.failed, false, false]);
  s.click(a);
  assert.deepEqual(look(a), ['', false, true], 'a new try clears the words');
  assert.equal(s.posted.length, 2);
  s.hear(answer('toolu_card_a2', 'no-such-outcome'));
  assert.deepEqual(look(a), [FV.NOT_MOVED.failed, false, false], 'an answer the page does not know counts as a failure');
  s.click(a);
  s.hear({ type: 'runInBackground', toolId: 'toolu_card_a2' });
  assert.deepEqual(look(a), [FV.NOT_MOVED.failed, false, false], 'and so does one with no outcome');

  const b = s.card('row-b', 'toolu_card_b2');
  s.click(b);
  s.hear(answer('toolu_card_b2', 'moved'));
  assert.deepEqual(look(b), ['', true, false], 'moved: no words and no button');
  s.update(b, { state: 'done' });
  assert.deepEqual(look(b), ['', true, false]);
});

test('a row whose call never can move gets no line for the words, as on a Codex or OpenCode page', () => {
  const s = stand();
  const a = s.card('row-a', 'call_card_x1', { movable: undefined });
  s.update(a, { state: 'done' });
  assert.deepEqual([a.bgNote, a.head.next, a.bgBtn.hidden], [undefined, null, true]);
  s.hear(answer('call_card_x1', 'disabled'));
  assert.deepEqual([a.bgNote, a.bgBtn.hidden], [undefined, true]);
});

test('a row that holds another call afterwards starts afresh', () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_a3');
  s.click(a);
  s.hear(answer('toolu_card_a3', 'notFound'));
  assert.deepEqual(look(a), [FV.NOT_MOVED.notFound, true, false]);
  s.update(a, { toolId: 'toolu_card_a3_next' });
  assert.deepEqual(look(a), ['', false, false]);
  s.update(a, { movable: false });
  assert.deepEqual(look(a), ['', true, false], 'a call that cannot move has no button');
});

test("once a call is answered 'disabled', cards with no answer of their own show no button until that card leaves the page", () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_a4');
  const b = s.card('row-b', 'toolu_card_b4');
  const c = s.card('row-c', 'toolu_card_c4');
  s.click(c);
  s.hear(answer('toolu_card_c4', 'failed'));
  s.click(a);
  s.hear(answer('toolu_card_a4', 'disabled'));
  assert.deepEqual(look(a), [FV.NOT_MOVED.disabled, true, false], 'the card that asked says why and has no button');
  assert.deepEqual(look(b), ['', true, false], 'a card that did not ask loses its button at once');
  assert.deepEqual(look(c), [FV.NOT_MOVED.failed, false, false], 'a card with an answer of its own keeps it');
  const d = s.card('row-d', 'toolu_card_d4');
  assert.deepEqual(look(d), ['', true, false], 'a call that comes later shows none either');

  s.nodes.clear();
  const e = s.card('row-a', 'toolu_card_a4');
  assert.deepEqual(look(e), ['', false, false], 'the page drawn afresh offers it again');
});

test("a 'disabled' answer to Focus view's button takes the button off the cards too, and its card says nothing", () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_a5');
  const b = s.card('row-b', 'toolu_card_b5');
  s.hear(answer('toolu_card_a5', 'disabled'));
  assert.deepEqual(look(a), ['', true, false]);
  assert.deepEqual(look(b), ['', true, false]);
  s.hear(answer('toolu_card_b5', 'notFound'));
  assert.deepEqual(look(b), ['', true, false], "an answer the card did not ask for is not the card's to say");
  assert.deepEqual(s.posted, []);
});

test('the page wires the card to it: the button asks, and each drawing of the row paints the button and the words', () => {
  assert.match(PAGE, /entry\.bgBtn\.addEventListener\('click', \(e\) => \{\n\s*e\.stopPropagation\(\);\n\s*askCardBg\(entry\);\n\s*\}\);/);
  assert.match(PAGE, /if \(entry\.bgBtn\) paintCardBg\(entry, item\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'runInBackground', toolId: it\.toolId, from: 'card' \}\);/);
  assert.doesNotMatch(PAGE, /type: 'runInBackground', toolId: entry\.item\.toolId \}/, 'no request goes without saying where it came from');
});

test("the host answers the card's Run in background with each call's outcome, and sends no note of its own", async () => {
  const conversation = createFakeConversation({ turns: [] });
  const answers = { 'toolu_card_h1': 'notFound', 'toolu_card_h2': 'moved', 'toolu_card_h3': 'disabled' };
  const asked = [];
  conversation.runInBackground = async (toolId) => { asked.push(toolId); if (toolId === 'toolu_card_boom') throw new Error('gone'); return answers[toolId] || 'failed'; };
  const panel = createFakePanel();
  const vscode = createFakeVscode();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    await drain();
    const before = panel.posted.length;
    const errors = vscode.rec.errors.length;
    for (const toolId of ['toolu_card_h1', 'toolu_card_h2', 'toolu_card_h3', 'toolu_card_h4', 'toolu_card_boom']) panel.fromPage({ type: 'runInBackground', toolId, from: 'card' });
    panel.fromPage({ type: 'runInBackground', toolId: '', from: 'card' });
    await drain();
    assert.deepEqual(asked, ['toolu_card_h1', 'toolu_card_h2', 'toolu_card_h3', 'toolu_card_h4', 'toolu_card_boom'], 'a request naming no call is not passed on');
    const got = panel.posted.slice(before).filter((m) => m.type === 'runInBackground' || m.type === 'note');
    assert.deepEqual(got.map((m) => [m.type, m.toolId, m.outcome]), [
      ['runInBackground', 'toolu_card_h1', 'notFound'],
      ['runInBackground', 'toolu_card_h2', 'moved'],
      ['runInBackground', 'toolu_card_h3', 'disabled'],
      ['runInBackground', 'toolu_card_h4', 'failed'],
      ['runInBackground', 'toolu_card_boom', 'failed'],
    ]);
    assert.equal(vscode.rec.errors.length, errors, 'a call the conversation failed to move is said on its card, not in a notification');
  } finally { chat.dispose(); }
  assert.doesNotMatch(PANEL, /BACKGROUND_NOTES/, "the host has no words of its own for it");
});

test("a conversation that cannot move calls answers 'notFound', so the button does not wait for ever", async () => {
  const conversation = createFakeConversation({ turns: [] });
  assert.equal(typeof conversation.runInBackground, 'undefined');
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    panel.fromPage({ type: 'ready' });
    await drain();
    const before = panel.posted.length;
    panel.fromPage({ type: 'runInBackground', toolId: 'toolu_card_n1', from: 'card' });
    await drain();
    assert.deepEqual(panel.posted.slice(before).filter((m) => m.type === 'runInBackground').map((m) => [m.toolId, m.outcome]), [['toolu_card_n1', 'notFound']]);
  } finally { chat.dispose(); }
});
