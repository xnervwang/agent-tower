// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stop button of the message box puts the keyboard back in the message box once it has stopped the turn, on every
 * agent's page, as a click on the Claude Code panel's Stop does: the button hides when the turn ends (paintSend), and
 * the focus it held would otherwise go to the page's body. Words selected in the log stay selected, as on the panel,
 * which leaves the focus alone then. The page's handler is run on stand-ins.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The part of chat.js from `from` up to `to`, which must both be there. */
function partOf(from, to) {
  const a = PAGE.indexOf(from);
  assert.ok(a >= 0, from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(b > a, to);
  return PAGE.slice(a, b);
}

const HANDLER = partOf("  stopBtn.addEventListener('click'", '  /* ---------- clicks in the log ---------- */');

/* The stop button's click on stand-ins: what happened, in order, with the box focusable or not and words selected in
   the log or not. */
function clickStop({ focusable = true, selected = false } = {}) {
  const seen = [];
  const listeners = {};
  const stopBtn = { addEventListener: (type, fn) => { listeners[type] = fn; } };
  const input = { focus: () => seen.push('focus') };
  const make = new Function('stopBtn', 'stopTurn', 'canFocus', 'input', 'selectedInLog', HANDLER);
  make(stopBtn, () => seen.push('stopTurn'), (x) => x === input && focusable, input, () => selected);
  assert.equal(typeof listeners.click, 'function', 'the stop button has a click handler');
  listeners.click({ type: 'click', detail: 1 });
  return seen;
}

test('a click on the stop button stops the turn and then puts the focus in the message box', () => {
  assert.deepEqual(clickStop(), ['stopTurn', 'focus']);
});

test('the stop button leaves the focus alone while words are selected in the log, or when the box cannot take it', () => {
  assert.deepEqual(clickStop({ selected: true }), ['stopTurn'], 'the selection in the log stays');
  assert.deepEqual(clickStop({ focusable: false }), ['stopTurn'], 'a box hidden or disabled is not focused');
});

test('the stop button does the same on every agent\'s page: its handler does not ask which agent the page is for', () => {
  assert.doesNotMatch(HANDLER, /AGENT|CX\b|CH\b|MPK/, 'no page of one agent alone');
});
