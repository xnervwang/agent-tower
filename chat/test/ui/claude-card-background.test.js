// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Run in background on a call's card, where the Claude Code panel's new look draws it: a command's as words at
 * its head's right end, any other call's (a subagent's) framed at the right of a line of its own under the head. The
 * button asks with `from: 'card'`, the host answers each call with the engine's outcome (src/ui/chat-panel.js), and the
 * card says why a call did not move, under a command's command and over another call's button, in the words Focus view
 * says over its own button (media/focus-view.js NOT_MOVED), keeping the button only after 'failed'. Once a call is answered 'disabled', a card or a Focus view row with
 * no answer of its own shows no button (media/chat.js paintCardBg, media/focus-view.js rows). A button that goes while
 * it holds the keyboard's focus hands it to its card's head or its Focus view row, as the panel moves it on once its
 * button goes (media/focus-view.js handFocus). The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FV = require('../../media/focus-view.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const { fakeEl, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
/* Lets the host's answer come: the fake conversation answers within the same round of promise callbacks. */
const drain = () => new Promise((r) => setImmediate(r));

/* The card's part of the page, run with made-up cards: the page's rows by id (`nodes`), what it posted, the host's
   messages played to it (hear), the document whose focus it reads (`doc`, `doc.at` the element holding the focus) and
   how often it painted Focus view's rows again (`painted`). */
const FROM = PAGE.indexOf("  /* ---------- Run in background on a call's card ---------- */");
const TO = PAGE.indexOf("\n  /* The reply's last row of text in the same turn", FROM);
function stand() {
  assert.ok(FROM > 0 && TO > FROM, "the page has the card's Run in background");
  const posted = [];
  const listeners = [];
  const window = { FocusView: FV, addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); } };
  const nodes = new Map();
  const el = (tag, cls) => { const e = fakeEl(tag); e.className = cls; return e; };
  const doc = { at: null, windowFocused: true, get activeElement() { return this.at; }, hasFocus() { return this.windowFocused; } };
  const focusLineOf = { painted: 0, paintAll() { this.painted += 1; } };
  const pg = new Function('nodes', 'api', 'window', 'el', 'document', 'focusLineOf', `${PAGE.slice(FROM, TO)}\nreturn { paintCardBg, askCardBg };`)(
    nodes, { postMessage: (m) => posted.push(m) }, window, el, doc, focusLineOf);
  const hear = (m) => { for (const fn of listeners) fn({ data: m }); };
  const card = (id, toolId, more = {}) => {
    const box = fakeEl('div');
    const head = fakeEl('div');
    head.focused = [];
    head.focus = (opts) => { head.focused.push(opts); doc.at = head; };
    box.append(head);
    const bgBtn = fakeEl('button');
    bgBtn.hidden = true;
    head.append(bgBtn);
    const entry = { item: { id, kind: 'tool', name: 'Bash', toolId, state: 'running', movable: true, ...more }, el: box, head, bgBtn };
    if (more.withBody) { entry.bodyBox = fakeEl('div'); entry.bodyBox.className = 'tool-body'; box.append(entry.bodyBox); }
    nodes.set(id, entry);
    pg.paintCardBg(entry);
    return entry;
  };
  /* The row drawn again with a newer item, as the page's fill() does. */
  const update = (entry, more) => { entry.item = { ...entry.item, ...more }; pg.paintCardBg(entry, entry.item); };
  return { posted, listeners, nodes, doc, focusLineOf, hear, card, update, click: (entry) => pg.askCardBg(entry) };
}
/* What a card shows: the words it says why with, whether its button is hidden, whether it is marked busy. */
const look = (e) => [e.bgNote ? e.bgNote.textContent : '', e.bgBtn.hidden, e.bgBtn.getAttribute('aria-disabled') === 'true'];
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
  assert.equal(a.head.nextElementSibling, a.bgNote, 'a command with nothing under its head says it right under the head');
  assert.deepEqual([a.bgNote.tagName, a.bgNote.className, a.bgNote.getAttribute('role')], ['DIV', 'tool-bg-note focus-bg-note under-command', 'status'], 'read out when words come');
  assert.equal(a.bgBtn.parent, a.head, "a command's button stays on its head");
  s.click(a);
  assert.deepEqual(s.posted, [{ type: 'runInBackground', toolId: 'toolu_card_a1', from: 'card' }]);
  assert.deepEqual(look(a), ['', false, true], 'the button waits for the answer');
  assert.equal(a.bgBtn.disabled, false, 'marked busy, not disabled, so that it keeps the focus while it waits');
  s.click(a);
  assert.equal(s.posted.length, 1, 'a click while it waits asks nothing');
  s.update(a, { output: 'line 1' });
  assert.deepEqual(look(a), ['', false, true], 'output coming in keeps it waiting');
  s.hear(answer('toolu_card_other', 'notFound'));
  assert.deepEqual(look(a), ['', false, true], "another call's answer changes nothing");
  s.hear(answer('toolu_card_a1', 'notFound'));
  assert.deepEqual(look(a), [FV.NOT_MOVED.notFound, true, false], 'not found: the words, and the button goes');
  assert.equal(a.bgNote.classList.contains('keeps-button'), false, 'and no sign with them');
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
  assert.equal(a.bgNote.classList.contains('keeps-button'), true, 'the words have the sign while the button stays');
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
  assert.deepEqual([a.bgNote, a.bgLine, a.head.nextElementSibling, a.bgBtn.hidden], [undefined, undefined, null, true]);
  s.hear(answer('call_card_x1', 'disabled'));
  assert.deepEqual([a.bgNote, a.bgLine, a.bgBtn.hidden], [undefined, undefined, true]);
});

test("a command says why under its command; any other call has a line of its own under its head, with why over the framed button", () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_c1', { withBody: true });
  assert.deepEqual([a.bgNote.previousElementSibling, a.bgBtn.parent, a.bgLine], [a.bodyBox, a.head, undefined], "a command's words come after its command, its button on the head");
  for (const name of ['Agent', 'Task', 'Monitor']) {
    const b = s.card(`row-${name}`, `toolu_card_${name}`, { name, withBody: true });
    assert.deepEqual([b.head.nextElementSibling, b.bgLine.className, b.bgLine.children, b.bgLine.hidden], [b.bgLine, 'tool-bg-line', [b.bgNote, b.bgBtn], false],
      `${name}: a line right under its head, the words over the button`);
    assert.equal(b.bgNote.className, 'tool-bg-note focus-bg-note', `${name}: in that line's colours`);
  }
  const p = s.card('row-p', 'toolu_card_p1', { name: 'PowerShell' });
  assert.deepEqual([p.bgBtn.parent, p.bgLine], [p.head, undefined], 'a PowerShell command keeps it on its head');
  const g = s.nodes.get('row-Agent');
  s.click(g);
  s.hear(answer('toolu_card_Agent', 'notFound'));
  assert.deepEqual([look(g), g.bgLine.hidden], [[FV.NOT_MOVED.notFound, true, false], false], 'the line stays for the words once the button goes');
  s.update(g, { state: 'done' });
  assert.deepEqual([look(g), g.bgLine.hidden], [['', true, false], true], 'and goes with them');
  const m = s.nodes.get('row-Task');
  s.click(m);
  s.hear(answer('toolu_card_Task', 'moved'));
  assert.equal(m.bgLine.hidden, true, 'a call that moved has no line');
});

test("the looks: a command's words at its head's end, underlined while pointed at; another call's button framed at its line's right, as under Focus view's row", () => {
  const rule = (selector) => {
    const at = CSS.indexOf(`\n${selector} {`);
    assert.ok(at >= 0, selector);
    return CSS.slice(at, CSS.indexOf('}', at));
  };
  assert.match(rule('body .tool-head .tool-act.tool-bg:hover'), /text-decoration: underline;/);
  assert.doesNotMatch(rule('body .tool-head .tool-act.tool-bg:hover'), /background/, 'no fill on pointing, as the panel has none');
  assert.match(rule('.focus-bg, .tool-bg-line'), /flex-direction: column;\n\s*align-items: flex-end;/);
  const framed = rule('.focus-bg-btn, .tool-bg-line > .tool-bg');
  for (const want of [/border: 1px solid var\(--at-hairline-strong/, /background: var\(--at-fill-control/, /border-radius: 6px;/, /font-weight: 500;/, /min-height: 24px;/]) assert.match(framed, want);
  assert.match(rule('.focus-bg-btn:hover:not(:disabled), .tool-bg-line > .tool-bg:hover'), /background: var\(--at-fill-hover/);
  assert.match(rule('body.vscode-high-contrast .focus-bg-btn:hover:not(:disabled), body.vscode-high-contrast .tool-bg-line > .tool-bg:hover'),
    /border-color: var\(--vscode-focusBorder\);/, 'in a high contrast theme its edge takes the focus colour on pointing');
  assert.match(rule('.focus-bg-note'), /font-size: 12px;/, 'why it did not move, in the small type');
  assert.match(rule('.tool-bg-line > .focus-bg-note'), /color: var\(--vscode-errorForeground\);/);
  assert.match(rule('.tool-bg-note.focus-bg-note.under-command'), /color: var\(--vscode-foreground\);/);
  assert.match(PAGE, /const BG_IN_HEAD = \/\^\(Bash\|PowerShell\)\$\/;/);
  assert.match(rule('.tool-bg-note.focus-bg-note.under-command.keeps-button::before'), /content: '\\ea87';\n\s*margin-right: 6px;\n\s*font-family: codicon;/, "the error sign before a command's words");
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

/* ---------- the keyboard's focus once a card's button goes ---------- */

test("a card's button that goes on its answer while it holds the focus hands it to the row's head, without scrolling; after 'failed' it keeps it", () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_f1');
  s.doc.at = a.bgBtn;
  s.click(a);
  assert.equal(s.doc.activeElement, a.bgBtn, 'it holds the focus while it waits');
  s.hear(answer('toolu_card_f1', 'failed'));
  assert.deepEqual([a.head.focused, s.doc.activeElement], [[], a.bgBtn], 'the button stays, and so does the focus');
  s.click(a);
  s.hear(answer('toolu_card_f1', 'notFound'));
  assert.deepEqual([a.head.focused, s.doc.activeElement, a.bgBtn.hidden], [[{ preventScroll: true }], a.head, true]);

  const b = s.card('row-b', 'toolu_card_f2');
  s.doc.at = b.bgBtn;
  s.click(b);
  s.hear(answer('toolu_card_f2', 'moved'));
  assert.deepEqual([b.head.focused, b.bgBtn.hidden], [[{ preventScroll: true }], true], 'a call that moved hands it on too');
});

test('the focus stays where it is when the button does not hold it, or when the window does not have it', () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_f3');
  const elsewhere = fakeEl('textarea');
  s.doc.at = elsewhere;
  s.click(a);
  s.hear(answer('toolu_card_f3', 'notFound'));
  assert.deepEqual([a.head.focused, s.doc.activeElement], [[], elsewhere]);
  const b = s.card('row-b', 'toolu_card_f4');
  s.doc.at = b.bgBtn;
  s.doc.windowFocused = false;
  s.click(b);
  s.hear(answer('toolu_card_f4', 'notFound'));
  assert.deepEqual(b.head.focused, [], 'a window in the background is left as it is');
});

test("a card's button that goes because its call ended, or because another call's answer refused moving, hands the focus on as well", () => {
  const s = stand();
  const a = s.card('row-a', 'toolu_card_f5');
  s.doc.at = a.bgBtn;
  s.update(a, { state: 'done' });
  assert.deepEqual(a.head.focused, [{ preventScroll: true }]);
  const b = s.card('row-b', 'toolu_card_f6');
  const c = s.card('row-c', 'toolu_card_f7');
  s.doc.at = c.bgBtn;
  s.click(b);
  s.hear(answer('toolu_card_f6', 'disabled'));
  assert.deepEqual([c.bgBtn.hidden, c.head.focused, b.head.focused], [true, [{ preventScroll: true }], []]);
});

/* ---------- Focus view's row and the session that refuses to move calls ---------- */

test("the first 'disabled' paints Focus view's rows again, so that they leave out their button too", () => {
  const s = stand();
  s.card('row-a', 'toolu_card_p1');
  s.card('row-b', 'toolu_card_p2');
  s.hear(answer('toolu_card_p1', 'notFound'));
  assert.equal(s.focusLineOf.painted, 0);
  s.hear(answer('toolu_card_p1', 'disabled'));
  assert.equal(s.focusLineOf.painted, 1);
  s.hear(answer('toolu_card_p2', 'disabled'));
  assert.equal(s.focusLineOf.painted, 1, 'once: the session refuses already');
  assert.match(PAGE, /refused: \(\) => bgRefused\(\),\n\s*under: focusAgents \? \(key\) => focusAgents\.under\(key\) : null,\n[\s\S]{0,600}?\}\) : \{ place\(\) \{\}/, "the page hands Focus view the session's refusal");
});

let fvN = 0;
const fvCall = (more = {}) => { fvN += 1; return { id: `fv${fvN}`, kind: 'tool', turn: 't1', toolId: `toolu_fv_${fvN}`, name: 'Bash', state: 'running', movable: true, at: 1000 + fvN, ...more }; };
/* A turn's calls in Focus view, folded under its row, with a document whose focus the test sets (`doc.at`), whether
   the window has it (`doc.windowFocused`) and whether the session refuses to move calls (`live.refused`). */
function focusRows(items) {
  const doc = fakeDocument();
  doc.createElement = (tag) => fakeEl(tag);
  doc.at = null;
  doc.windowFocused = true;
  Object.defineProperty(doc, 'activeElement', { get() { return doc.at; } });
  doc.hasFocus = () => doc.windowFocused;
  const log = fakeEl('div');
  doc.body.append(log);
  const rows = {};
  for (const it of items) { rows[it.id] = { el: fakeEl('div'), item: it }; log.append(rows[it.id].el); }
  const posted = [];
  const live = { refused: false };
  const lines = FV.rows({ doc, entry: (id) => rows[id] || null, isOpen: () => false, toggle() {}, post: (m) => posted.push(m), refused: () => live.refused });
  lines.place(new Map([['t1', { before: items[0].id, last: items[items.length - 1].id, ids: items.map((c) => c.id) }]]));
  const line = log.children.find((c) => /^focus-line /.test(c.className));
  const bg = log.children.find((c) => /^focus-bg /.test(c.className));
  line.focused = [];
  line.focus = (opts) => { line.focused.push(opts); doc.at = line; };
  return { doc, rows, posted, live, lines, line, bg, btn: bg.children.find((c) => c.className === 'focus-bg-btn'), note: bg.children.find((c) => c.className === 'focus-bg-note') };
}
/* What Focus view's Run in background row shows: whether it is hidden, its words, whether its button is hidden, whether
   the button is marked busy. */
const fvLook = (s) => [s.bg.hidden, s.note.textContent, s.btn.hidden, s.btn.getAttribute('aria-disabled') === 'true'];

test("Focus view's row stays away while the session refuses to move calls, unless it has an answer of its own", () => {
  const s = focusRows([fvCall()]);
  assert.deepEqual(fvLook(s), [false, '', false, false]);
  s.live.refused = true;
  s.lines.paintAll();
  assert.deepEqual(fvLook(s), [true, '', false, false], 'no row for a call nobody asked about');
  s.live.refused = false;
  s.lines.paintAll();
  s.btn.click();
  assert.deepEqual(fvLook(s), [false, '', false, true], 'busy while it waits, and not disabled');
  assert.equal(s.btn.disabled, false);
  s.btn.click();
  assert.equal(s.posted.length, 1, 'a click while it waits asks nothing');
  s.live.refused = true;
  s.lines.paintAll();
  assert.deepEqual(fvLook(s), [true, '', false, true], 'nor while its answer is still to come');
  s.lines.answer(s.posted[0].toolId, 'disabled');
  assert.deepEqual(fvLook(s), [false, FV.NOT_MOVED.disabled, true, false], 'its own answer it says, with no button');

  const t = focusRows([fvCall()]);
  t.btn.click();
  t.lines.answer(t.posted[0].toolId, 'failed');
  t.live.refused = true;
  t.lines.paintAll();
  assert.deepEqual(fvLook(t), [false, FV.NOT_MOVED.failed, false, false], 'a row that failed keeps its words and its button');
});

test("Focus view's row goes once a call moved, and comes back for the calls that run on", () => {
  const a = fvCall();
  const b = fvCall();
  const s = focusRows([a, b]);
  s.btn.click();
  s.lines.answer(a.toolId, 'moved');
  assert.deepEqual(fvLook(s), [false, '', false, true], 'one answer of two: it still waits');
  s.lines.answer(b.toolId, 'notFound');
  assert.deepEqual(fvLook(s), [true, '', false, false], 'one moved: no row, as the panel draws none');
  s.rows[a.id].item = { ...a, state: 'done', movable: undefined };
  s.lines.paint('t1');
  assert.deepEqual(fvLook(s), [false, '', false, false], 'the call that runs on can be asked about afresh');
});

test("Focus view's button that goes while it holds the focus hands it to the turn's row, without scrolling", () => {
  const s = focusRows([fvCall()]);
  s.doc.at = s.btn;
  s.btn.click();
  s.lines.answer(s.posted[0].toolId, 'failed');
  assert.deepEqual([s.line.focused, s.doc.activeElement], [[], s.btn], 'after a failure the button stays, and so does the focus');
  s.btn.click();
  s.lines.answer(s.posted[1].toolId, 'notFound');
  assert.deepEqual([s.line.focused, s.doc.activeElement, s.btn.hidden], [[{ preventScroll: true }], s.line, true]);

  const m = focusRows([fvCall()]);
  m.doc.at = m.btn;
  m.btn.click();
  m.lines.answer(m.posted[0].toolId, 'moved');
  assert.deepEqual([m.line.focused, m.bg.hidden], [[{ preventScroll: true }], true], 'a row that goes once its call moved hands it on too');

  const e = focusRows([fvCall()]);
  e.doc.at = e.btn;
  e.rows[Object.keys(e.rows)[0]].item = { ...e.rows[Object.keys(e.rows)[0]].item, state: 'done', movable: undefined };
  e.lines.paint('t1');
  assert.deepEqual([e.line.focused, e.bg.hidden], [[{ preventScroll: true }], true], 'and so does a row that goes because its call ended');

  const w = focusRows([fvCall()]);
  w.doc.at = w.btn;
  w.doc.windowFocused = false;
  w.btn.click();
  w.lines.answer(w.posted[0].toolId, 'notFound');
  assert.deepEqual(w.line.focused, [], 'a window in the background is left as it is');
  const o = focusRows([fvCall()]);
  const elsewhere = fakeEl('textarea');
  o.doc.at = elsewhere;
  o.btn.click();
  o.lines.answer(o.posted[0].toolId, 'notFound');
  assert.deepEqual([o.line.focused, o.doc.activeElement], [[], elsewhere], 'nor is a focus the button did not hold');
});
