// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a selection takes of the button at the end of a call's row on a Claude Code or OpenCode page, as the Claude Code
 * panel's new look has it (media/claude-ended-fold.js startsNoSelection, media/claude-ended-fold.css): a press on the
 * button off its words (on the caret, or the room round them that takes the pointer) starts no selection, nor does the
 * second press of a double click, which folds the change twice; the focus goes to the button all the same. A count's
 * figures and the space between them, and a pill's words, are selected as any of the row's; Command's words are not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const { fakeEl } = require('./codex-fake-page');
const { rulesOf, of } = require('./css-rules');

const SHEET = rulesOf(fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-ended-fold.css'), 'utf8'));
const PG = 'body:not([data-agent="Codex"])';
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };
const EDIT = Object.freeze({ kind: 'edit', added: 1, removed: 1, rows: Object.freeze([{ k: '-', t: 'a' }, { k: '+', t: 'b' }]) });

/* A row's state with `words`, its own box from x 100 to 140 and y 10 to 24, listening as the page's elements do. */
function stateWith(words) {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  const state = fakeEl('span');
  state.className = 'tool-state';
  state.textContent = words;
  const on = {};
  state.addEventListener = (type, fn) => { on[type] = fn; };
  state.getBoundingClientRect = () => ({ left: 100, right: 140, top: 10, bottom: 24 });
  let focused = 0;
  state.focus = () => { focused++; };
  h.append(state, fakeEl('span'));
  /* A press at (x, y), `detail` its count of clicks: whether its default went. */
  const press = (x, y, detail = 1) => { let kept = true; on.mousedown({ clientX: x, clientY: y, detail, preventDefault: () => { kept = false; } }); return kept; };
  return { state, press, focused: () => focused };
}

test('a press on the count\'s words starts a selection; one on the caret or the room round them does not, the focus going to the button', () => {
  const { state, press, focused } = stateWith('+1 −1');
  EF.paint(state, true, true, DOC);
  assert.equal(press(110, 16), true, 'on the figures');
  assert.equal(focused(), 0);
  assert.equal(press(145, 16), false, 'on the caret, after the words');
  assert.equal(press(97, 16), false, 'in the room before them');
  assert.equal(press(120, 30), false, 'under them');
  assert.equal(focused(), 3, 'the button takes the focus each time');
});

test('the second press of a double click starts no selection, on a count, a pill or a write\'s lines', () => {
  for (const words of ['+1 −1', 'Declined', '3 lines']) {
    const { state, press } = stateWith(words);
    EF.paint(state, true, true, DOC);
    assert.equal(press(110, 16, 1), true, `${words}: the first press on its words`);
    assert.equal(press(110, 16, 2), false, `${words}: the second`);
  }
});

test('Command\'s words take no part in a selection: any press on it starts none', () => {
  const { state, press } = stateWith('Command');
  EF.paint(state, EF.commands({ words: 'Command', shut: true }), false, DOC);
  assert.equal(state.classList.contains(EF.NAMED), true);
  assert.equal(press(110, 16), false);
  assert.deepEqual(of(SHEET, `${PG} .tool-head > .tool-state.ended-fold.named-fold`), { 'user-select': 'none' });
});

test('once the state is no such button, a press is its own again, and the listener is added once', () => {
  const { state, press } = stateWith('Command');
  let added = 0;
  const add = state.addEventListener;
  state.addEventListener = (...a) => { added++; add(...a); };
  EF.paint(state, 'Command', false, DOC);
  EF.paint(state, 'Command', true, DOC);
  assert.equal(added, 1);
  EF.paint(state, false, false, DOC);
  assert.equal(state.classList.contains(EF.NAMED), false);
  assert.equal(press(145, 16, 2), true, 'no longer kept from selecting');
});

test('no rule takes a count\'s figures, a write\'s lines or a pill\'s words out of a selection', () => {
  const none = SHEET.filter((r) => r.decl['user-select'] === 'none').map((r) => r.selector);
  assert.deepEqual(none, [`${PG} .tool-head > .tool-state.ended-fold.named-fold`]);
  assert.equal(EF.counts({ counted: true, change: EDIT }), true);
});

test('a press that ends a drag over a row\'s head keeps the selection and opens and shuts nothing, on a Claude Code or OpenCode page', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  const guard = '      const sel = EFOLD && e.detail === 1 && window.getSelection ? window.getSelection() : null;\n'
    + '      if (sel && !sel.isCollapsed && sel.containsNode(toolHead, true)) return;\n';
  const at = page.indexOf(guard);
  assert.ok(at > 0, 'a single press with words of the head selected');
  const toggles = page.indexOf('{ entry.touched = true; setOpen(entry, !entry.open); fill(entry, entry.item); }', at);
  assert.ok(toggles > at && toggles - at < 800, 'before the head opens or shuts the row');
  assert.ok(page.lastIndexOf("const toolHead = target.closest('.tool-head');", at) > page.lastIndexOf("log.addEventListener('click'", at), "in the log's click handler, for a row's head");
});

test('a press on the button at a row\'s end let go off it opens and shuts nothing, as the panel takes it for no click', () => {
  const page = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.ok(page.includes("  let pressedOn = null;\n  log.addEventListener('mousedown', (e) => { pressedOn = e.target; }, true);\n  log.addEventListener('click', (e) => {"),
    'the log notes where each press was, before its clicks are handled');
  const guard = "      if (EFOLD && e.detail === 1 && pressedOn && pressedOn.closest && pressedOn.closest('.tool-state.ended-fold') && !target.closest('.tool-state.ended-fold')) return;\n";
  const at = page.indexOf(guard);
  assert.ok(at > 0);
  const toggles = page.indexOf('{ entry.touched = true; setOpen(entry, !entry.open); fill(entry, entry.item); }', at);
  assert.ok(toggles > at && toggles - at < 400, 'before the head opens or shuts the row');
});
