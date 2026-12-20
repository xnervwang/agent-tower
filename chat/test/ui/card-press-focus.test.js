// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A press on a waiting request's card leaves the keyboard's focus where it was, as a click on the Claude Code panel's
 * card leaves it in the message box, on every agent's page (chat.js keepFocusOnPress, P.pressKeepsFocus):
 *   - which presses: anywhere on the card but on its controls, a label of one, its text fields and the parts that take
 *     the focus themselves;
 *   - the page's handler, run on stand-in elements: the card gives up its tabindex while the press lasts and takes it
 *     back; the focus goes back to the message box, or to the answer it was on, unless the press selected words; a
 *     press on an answer, with another button, or on a card already answered is left to the page;
 *   - what Esc and Enter then do: from the message box Esc stops a running turn (only with escapeStops off does it
 *     decline the request), and Enter in the empty box answers the request with its first answer; with the focus on
 *     one of the card's answers Esc declines the request.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const RC = require('../../media/claude-request-card.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* Whether stand-in `n` matches one simple selector of a list: a tag, an attribute with or without a tag, and the
   attribute with or without a value. */
function matchesOne(n, sel) {
  const m = /^([a-z]*)(?:\[([a-z-]+)(?:="([^"]*)")?\])?$/.exec(sel.trim());
  if (!m) return false;
  if (m[1] && n.tagName.toLowerCase() !== m[1]) return false;
  if (!m[2]) return !!m[1];
  if (!Object.prototype.hasOwnProperty.call(n.attrs, m[2])) return false;
  return m[3] === undefined || n.attrs[m[2]] === m[3];
}
/* A stand-in page element: its tag, its parent and attributes, and the methods the page's code calls on it. */
function node(tag, parent, attrs = {}) {
  const n = {
    tagName: tag.toUpperCase(), parentElement: parent || null, attrs: { ...attrs }, listeners: {}, focused: 0,
    isContentEditable: attrs.contenteditable === 'true' || attrs.contenteditable === 'plaintext-only',
    contains(x) { for (let at = x; at; at = at.parentElement) if (at === n) return true; return false; },
    matches(sel) { return sel.split(',').some((s) => matchesOne(n, s)); },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(n.attrs, k); },
    removeAttribute(k) { delete n.attrs[k]; },
    addEventListener(type, fn) { (n.listeners[type] = n.listeners[type] || []).push(fn); },
    focus() { n.focused++; },
  };
  Object.defineProperty(n, 'tabIndex', { get: () => (n.hasAttribute('tabindex') ? Number(n.attrs.tabindex) : -1), set: (v) => { n.attrs.tabindex = String(v); } });
  return n;
}

/* A card as the page draws one: its title's words, its answers, the box for other words in its row, a folder box that
   takes the focus itself, a link; the log it is in and the message box. */
function cardPage() {
  const body = node('body');
  const log = node('div', body, { tabindex: '0' });
  const input = node('textarea', body);
  const card = node('div', log, { tabindex: '-1' });
  const title = node('div', card);
  const words = node('span', title);
  const actions = node('div', card);
  const allow = node('button', actions);
  const inner = node('span', allow);
  const deny = node('button', actions);
  const row = node('label', actions);
  const key = node('span', row);
  const box = node('input', row);
  const folder = node('div', card, { tabindex: '0' });
  const link = node('a', card, { href: '#' });
  const command = node('div', card, { contenteditable: 'plaintext-only' });
  return { body, log, input, card, title, words, allow, inner, deny, row, key, box, folder, link, command };
}

test('a press on the card leaves the focus where it was, except on its controls, labels, text fields and its own focusable parts', () => {
  const p = cardPage();
  assert.equal(P.pressKeepsFocus(p.words, p.card), true, 'the words of its title');
  assert.equal(P.pressKeepsFocus(p.title, p.card), true, 'its title');
  assert.equal(P.pressKeepsFocus(p.card, p.card), true, 'the card itself, including the space around its parts');
  assert.equal(P.pressKeepsFocus(p.allow, p.card), false, 'an answer takes the press');
  assert.equal(P.pressKeepsFocus(p.inner, p.card), false, 'and so does an element inside an answer');
  assert.equal(P.pressKeepsFocus(p.key, p.card), false, 'the label row of the box for other words passes the focus to the box');
  assert.equal(P.pressKeepsFocus(p.box, p.card), false, 'the box for other words');
  assert.equal(P.pressKeepsFocus(p.command, p.card), false, 'a command box the user can change');
  assert.equal(P.pressKeepsFocus(p.folder, p.card), false, 'a part that takes the focus itself');
  assert.equal(P.pressKeepsFocus(p.link, p.card), false, 'a link');
  assert.equal(P.pressKeepsFocus(p.log, p.card), false, 'not on the card');
  assert.equal(P.pressKeepsFocus(null, p.card), false);
  assert.equal(P.pressKeepsFocus(p.words, null), false);
});

/* The text of function `name` in chat.js, through its closing brace. */
function fnText(name) {
  const at = PAGE.indexOf(`  function ${name}(`);
  assert.ok(at >= 0, `chat.js has ${name}()`);
  const end = PAGE.indexOf('\n  }\n', at);
  return PAGE.slice(at, end + 4);
}

/* The page's keepFocusOnPress on the card of `p`, with the focus on `from` and the selection `selection` once the press
   ends, on a page of `agent`; `press(target, how)` presses on `target` and lets go there: mousedown, the focus put on
   the log as the browser puts it for a press on what does not take it, or on the card while it keeps its tabindex,
   then click. Timers are run when asked. */
function wire(p, { answered = false, agent = 'Claude Code' } = {}) {
  const timers = [];
  const doc = { activeElement: p.input, body: p.body, selection: 'Caret', getSelection() { return { type: doc.selection }; } };
  const entry = { el: p.card, item: { kind: 'permission', decision: answered ? 'allowOnce' : null }, sent: false };
  const canFocus = (x) => !!x && x !== p.body;
  const keep = new Function('P', 'document', 'canFocus', 'setTimeout', 'AGENT', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${fnText('keepFocusOnPress')}\nreturn keepFocusOnPress;`)(P, doc, canFocus, (fn) => timers.push(fn), agent);
  keep(entry);
  const fire = (type, e) => { for (const fn of p.card.listeners[type] || []) fn(e); };
  return {
    doc, timers,
    press(target, { button = 0, selects = false, focusTo } = {}) {
      fire('mousedown', { button, target });
      const during = p.card.hasAttribute('tabindex');
      doc.activeElement = focusTo || (during ? p.card : p.log);
      if (selects) doc.selection = 'Range';
      fire('click', { button, target });
      return { tabindexDuring: during };
    },
  };
}

test('the page gives the focus back after a press on the card\'s words, and keeps words the press selected', () => {
  /* From the message box: the card gives up its tabindex while the press lasts, so the focus goes to the log, and then
     back to the box; the card has its tabindex again. */
  const a = cardPage();
  const w = wire(a);
  const one = w.press(a.words);
  assert.equal(one.tabindexDuring, false, 'the card is not a tab stop during the press');
  assert.equal(a.input.focused, 1, 'the message box has the focus back');
  assert.equal(a.card.attrs.tabindex, '-1', 'and the card has tabindex -1 again');
  assert.equal(w.timers.length, 1, 'a timer also restores it if no click follows');
  /* A press that selected words of the card leaves the focus on the log, the words still selected. */
  const b = cardPage();
  const wb = wire(b);
  wb.press(b.title, { selects: true });
  assert.equal(b.input.focused, 0, 'words selected: the focus stays where the press put it');
  assert.equal(wb.doc.activeElement, b.log);
  /* With the focus on an answer, put there by the keyboard, a press on the title gives it back to that answer. */
  const c = cardPage();
  const wc = wire(c);
  wc.doc.activeElement = c.allow;
  wc.press(c.words);
  assert.equal(c.allow.focused, 1, 'the focus returns to the answer');
  assert.equal(c.input.focused, 0);
  /* With the focus nowhere, it stays where the press put it. */
  const d = cardPage();
  const wd = wire(d);
  wd.doc.activeElement = d.body;
  wd.press(d.words);
  assert.equal(d.input.focused + d.body.focused, 0, 'nothing to give it back to');
});

test('on a Codex page a press on the card\'s words keeps the focus in the card: back on the answer that had it, else on the card itself, as on the card of Codex\'s own question', () => {
  const a = cardPage();
  /* As chat.js makes a Codex page's card: in the Tab order. */
  a.card.tabIndex = 0;
  const w = wire(a, { agent: 'Codex' });
  const one = w.press(a.words);
  assert.equal(one.tabindexDuring, true, 'the card keeps its tabindex, so the press puts the focus on it');
  assert.equal(w.doc.activeElement, a.card);
  assert.equal(a.input.focused, 0, 'the focus is not given back to the message box');
  assert.equal(w.timers.length, 0);
  assert.equal(a.card.tabIndex, 0, 'and its tabindex is left as the page set it, in the Tab order');
  /* With the focus on its Allow once, where the request put it, the press gives it back there, as on the other pages,
     and the card's tabindex of 0 comes back after the press. */
  const b = cardPage();
  b.card.tabIndex = 0;
  const wb = wire(b, { agent: 'Codex' });
  wb.doc.activeElement = b.allow;
  const two = wb.press(b.words);
  assert.equal(two.tabindexDuring, false, 'the card is no tab stop while the press lasts');
  assert.equal(b.allow.focused, 1, 'the focus returns to the answer');
  assert.equal(b.card.tabIndex, 0, 'and the card is in the Tab order again');
});

test('a press on an answer, with another button or on a card already answered is the page\'s own', () => {
  const a = cardPage();
  const w = wire(a);
  const pressed = w.press(a.allow, { focusTo: a.allow });
  assert.equal(pressed.tabindexDuring, true, 'an answer: the card keeps its tabindex');
  assert.equal(a.input.focused, 0, 'and the focus stays on the answer');
  assert.equal(w.doc.activeElement, a.allow);
  const b = cardPage();
  const wb = wire(b);
  wb.press(b.words, { button: 2 });
  assert.equal(b.input.focused, 0, 'the right button');
  const c = cardPage();
  const wc = wire(c, { answered: true });
  const settled = wc.press(c.words);
  assert.equal(settled.tabindexDuring, true, 'a card already answered');
  assert.equal(c.input.focused, 0);
});

test('both kinds of request card are wired, and keep their tabindex of -1 for the keyboard', () => {
  assert.match(PAGE, /case 'permission': \{\n\s*entry\.el = el\('div', 'permission'\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*entry\.el\.tabIndex = -1;\n\s*keepFocusOnPress\(entry\);/, 'a permission request\'s card');
  assert.match(PAGE, /entry\.el = el\('div', 'permission q-approval'\);\n\s*entry\.el\.tabIndex = -1;\n\s*keepFocusOnPress\(entry\);/, 'an approval\'s');
});

test('with the focus in the message box, Esc stops the running turn and Enter in an empty box answers the request; with the focus on an answer, Esc declines the request', () => {
  /* The page's Esc with a request waiting while the turn runs: stop it, unless escapeStops is off. */
  assert.equal(C.escapeAction({ status: 'waiting', stops: true, request: true }), 'abort', 'from the box: the turn stops');
  assert.equal(C.escapeAction({ status: 'waiting', stops: false, request: true }), 'deny', 'escapeStops off: the request is declined');
  /* The card takes Esc only with the focus on it (openPermission(document.activeElement)): on an answer it declines. */
  assert.equal(RC.cardEscape({ onCard: false }), '', 'the focus off the card: Esc is the page\'s');
  assert.equal(RC.cardEscape({ onCard: true }), 'decline', 'on an answer: the request is declined');
  assert.match(PAGE, /const onCard = CESC && NEW_LOOK && \(act === 'abort' \|\| act === 'deny'\) \? openPermission\(document\.activeElement\) : null;/);
  const p = cardPage();
  p.input.value = '';
  assert.equal(P.enterAnswers(p.input, p.input, p.card, false), true);
  p.input.value = 'fix it';
  assert.equal(P.enterAnswers(p.input, p.input, p.card, false), false, 'words in the box: Enter sends them');
});
