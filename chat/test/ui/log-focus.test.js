// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The log as the agents' panels' list of messages (media/chat.js, chat.css): a region named for the session,
 * Conversation on Codex's page, that a click on its empty room or Tab gives the focus to, with no ring, and no handler
 * of the page's that moves that focus on to the message box. Enter with the focus on it answers the request waiting,
 * as both panels do. OpenCode's request card lights the answer the focus is on and keeps it lit once the focus leaves,
 * as Claude Code's does, and Enter gives that one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const slice = (from, to) => {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `the page has ${from.trim().slice(0, 50)}`);
  return PAGE.slice(a, b);
};

test('the log is a region named for the session that a click on its empty room gives the focus to, with no ring', () => {
  assert.match(PAGE, /\n {2}log\.tabIndex = 0;\n {2}log\.setAttribute\('role', 'region'\);\n {2}log\.setAttribute\('aria-label', LOOK === 'codex' \? 'Conversation' : `\$\{AGENT\} session`\);\n/,
    "Claude Code session, OpenCode session, or Conversation on Codex's page, in the order of Tab");
  assert.match(CSS, /\n#log:focus \{\n {2}outline: none;\n\}\n/, 'no ring, as on both panels');
});

test('no click on the log moves its focus on to the message box', () => {
  const handlers = [];
  const re = /\n {2}log\.addEventListener\('click', /g;
  for (let m; (m = re.exec(PAGE));) {
    const end = PAGE.indexOf('\n  });\n', m.index);
    const line = PAGE.indexOf('\n', m.index + 1);
    handlers.push(PAGE.slice(m.index, PAGE.slice(m.index, line).trim().endsWith(');') ? line : end));
  }
  assert.ok(handlers.length >= 1, 'the page has click handlers on the log');
  for (const h of handlers) assert.ok(!/\binput\.focus\(/.test(h), `no handler focuses the box: ${h.trim().slice(0, 60)}`);
  assert.ok(!PAGE.includes('const LOG_CONTROLS'), 'no list of what a click on the log may leave the focus on');
});

test('Enter with the focus on the log answers the request waiting, as from nowhere on the page', () => {
  assert.match(PAGE, /const active = document\.activeElement === log \? document\.body : document\.activeElement;\n\s*if \(!RC\.entersAnswer\(e, \{ active, box: input, body: document\.body, listOpen: !!menu \}\)\) return;/,
    "Claude Code's page: its card's lit answer, as from nowhere");
  assert.match(PAGE, /const at = document\.activeElement;\n\s*const on = at === log \? keyRequest\(\) : openPermission\(at\);\n\s*if \(on && \(at === log \? !menu && !on\.el\.classList\.contains\('folded'\) : P\.enterAnswers\(at, input, on\.el, !!menu\)\) && answerFirst\(on\)\) \{ e\.preventDefault\(\); return; \}/,
    'the other pages: the oldest request waiting, unless its card is folded');
  assert.match(PAGE, /const cxEnter = hook\('cxPageEnter'\);\n\s*const reach = !!ask && !typing && !ownButton && \(LOOK === 'codex' \? \(ask\.el\.contains\(at\) \? !cxCovered\(ask\.el\) : !!cxEnter && cxEnter\(ask, e, at\)\) : at === document\.body \|\| at === log \|\| ask\.el\.contains\(at\)\);\n[^\n]*\n\s*const cxPick = hook\('cxPickFirst'\);\n\s*if \(reach && \(\(cxPick \? cxPick\(ask, at\) : false\) \|\| can\)\) \{ e\.preventDefault\(\); answerAsk\(ask, true\); return; \}/,
    "the answer picked on Claude Code's question card");
});

/* An element that keeps listeners, classes and data, as the page's do. */
function el(cls = '') {
  const classes = new Set(cls.split(/\s+/).filter(Boolean));
  const e = { dataset: {}, listeners: {}, hidden: false, disabled: false,
    classList: { contains: (c) => classes.has(c), toggle: (c, on) => { if (on) classes.add(c); else classes.delete(c); return on; } },
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    closest(sel) { return sel === 'button[data-decision]' && this.dataset.decision ? this : null; } };
  return e;
}
const fire = (x, type, ev) => { for (const fn of x.listeners[type] || []) fn({ type, ...ev }); };
function card() {
  const decide = ['allowOnce', 'allowSession', 'deny'].map((d, i) => { const b = el(i === 0 ? 'primary' : ''); b.dataset.decision = d; return b; });
  return { actions: el('perm-actions'), decide, item: { kind: 'permission', decision: null }, choiceKey: '' };
}
const lit = (entry) => entry.decide.filter((b) => b.classList.contains('primary')).map((b) => b.dataset.decision);
/* The abilities of the page of a program that speaks ACP (OpenCode's, Antigravity's), and those of a Codex page. */
const ACP = new Set(['acpRequests', 'acpCommands']);
const NONE = new Set();
const wire = new Function('entry', 'RC', 'NEW_LOOK', 'paintLit', 'CAPS',
  slice("        if (RC && NEW_LOOK) {\n          entry.actions.dataset.lit = '';", "        entry.hint = el('div', 'prompt-hint'"));

test("an OpenCode or Antigravity card lights the answer the focus is on and keeps it lit when the focus leaves, as Claude Code's does", () => {
  const entry = card();
  wire(entry, null, true, null, ACP);
  assert.equal(entry.actions.dataset.lit, '', 'the card says its answer lit moves');
  assert.deepEqual(lit(entry), ['allowOnce'], 'Allow once is lit first');
  fire(entry.actions, 'focusin', { target: entry.decide[2] });
  assert.deepEqual(lit(entry), ['deny'], 'Deny, with the focus on it');
  fire(entry.actions, 'focusin', { target: entry.decide[1] });
  assert.deepEqual(lit(entry), ['allowSession'], 'the second answer, with the focus on it');
  fire(entry.actions, 'focusin', { target: el() });
  assert.deepEqual(lit(entry), ['allowSession'], 'and it stays lit when the focus goes on');
  entry.choiceKey = '[{"id":"keep"}]';
  fire(entry.actions, 'focusin', { target: entry.decide[2] });
  assert.deepEqual(lit(entry), ['allowSession'], 'answers the agent lists itself keep their own lighting');
  entry.choiceKey = '';
  entry.item.decision = 'allowOnce';
  fire(entry.actions, 'focusin', { target: entry.decide[0] });
  assert.deepEqual(lit(entry), ['allowSession'], 'nor does an answered request change');
  const codex = card();
  wire(codex, null, true, null, NONE);
  assert.deepEqual([codex.actions.dataset.lit, (codex.actions.listeners.focusin || []).length], [undefined, 0], "Codex's card keeps its first lit");
});

test("Enter gives the answer an OpenCode or Antigravity card has lit", () => {
  const answered = [];
  const answerFirst = new Function('RC', 'NEW_LOOK', 'CAPS', 'answer', `${slice('  function answerFirst(entry) {', '\n  function setFolded(')}\nreturn answerFirst;`)(null, true, ACP, (e, d) => answered.push(d));
  const entry = card();
  wire(entry, null, true, null, ACP);
  fire(entry.actions, 'focusin', { target: entry.decide[2] });
  assert.equal(answerFirst(entry), true);
  assert.deepEqual(answered, ['deny'], 'Deny, lit');
  entry.decide[2].disabled = true;
  answerFirst(entry);
  assert.deepEqual(answered, ['deny', 'allowOnce'], 'one lit that cannot be pressed: the first that can');
  const codexAnswer = new Function('RC', 'NEW_LOOK', 'CAPS', 'answer', `${slice('  function answerFirst(entry) {', '\n  function setFolded(')}\nreturn answerFirst;`)(null, true, NONE, (e, d) => answered.push(d));
  const other = card();
  other.decide[0].classList.toggle('primary', false);
  other.decide[2].classList.toggle('primary', true);
  codexAnswer(other);
  assert.equal(answered.at(-1), 'allowOnce', "Codex's page: its first answer, as Codex's Allow once");
});
