// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode and channel pickers keep the room of their widest choice to their left (media/pick-room.js, chat.css), so
 * that another choice moves none of the buttons before them:
 *   the room     how much wider the widest choice is than the picker as drawn, never below 0, and 0 with no choices
 *   the watch    each picker in the row gets --pick-room whenever its choice changes, except on a Codex page
 *   the sheet    chat.css makes it the picker's left margin on a Claude Code or OpenCode page, outside the narrow box's
 *                lines, and the page loads pick-room.js after chat.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/pick-room.js');
const { at: pageAt } = require('./page-order');

const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');

test('the room is how much wider the widest choice is than the picker as drawn', () => {
  assert.equal(R.room([30, 52.5, 41], 30), 22.5);
  assert.equal(R.room([30, 52.5, 41], 52.5), 0, 'the widest shown: no room');
  assert.equal(R.room([30, 41], 45), 0, 'drawn wider than any choice (the plan room): none');
  assert.equal(R.room([], 30), 0);
  assert.equal(R.room([30, NaN, 41], 30), 11, 'a choice that could not be measured is left out');
  assert.equal(R.room([30, 41], 0), 0, 'a picker with no width gets none');
});

/* A row of one picker whose choices are `texts`, with the choice at index `shown` selected, each drawn as wide as its
   text. */
function row(texts, shown, agent = 'Claude Code') {
  const listeners = {};
  const style = new Map();
  const pick = { style: { getPropertyValue: (k) => style.get(k) || '', setProperty: (k, v) => style.set(k, v) } };
  const options = texts.map((t) => ({ textContent: t, hidden: false }));
  const sel = { parentElement: pick, options, selected: shown, get selectedOptions() { return [options[this.selected]]; },
    getBoundingClientRect() { return { width: texts[this.selected].length * 7 }; }, addEventListener: (k, fn) => { listeners[k] = fn; } };
  const doc = { body: { dataset: { agent, look: agent === 'Codex' ? 'codex' : 'panel' } }, querySelectorAll: (q) => (q === R.SELECTS ? [sel] : []) };
  global.getComputedStyle = () => ({ maxWidth: '110px' });
  return { doc, sel, room: () => style.get('--pick-room'), change: () => listeners.change() };
}

test('each picker in the row has its --pick-room set again whenever its choice changes', () => {
  const r = row(['Manual', 'Accept edits', 'Plan'], 0);
  const measure = (text) => text.length * 7;
  try {
    assert.ok(R.watch(r.doc, measure));
    assert.equal(r.room(), '42px', '"Accept edits" is 6 letters wider than "Manual"');
    r.sel.selected = 1;
    r.change();
    assert.equal(r.room(), '0px');
    r.sel.selected = 2;
    r.change();
    assert.equal(r.room(), '56px', 'the drawn width plus the room is the widest choice\'s width, whichever choice is shown');
    const cx = row(['Default', 'Full access'], 0, 'Codex');
    assert.equal(R.watch(cx.doc, measure), null, 'a Codex page draws its own mode button');
    assert.equal(cx.room(), undefined);
  } finally { delete global.getComputedStyle; }
});

test('chat.css makes the room the picker\'s left margin outside the narrow box\'s lines, and the page loads the script after chat.js', () => {
  const rule = '\nbody:not([data-agent="Codex"]) #tools .mode-pick {\n  margin-left: var(--pick-room, 0px);\n}';
  const narrow = CSS.lastIndexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {');
  assert.ok(CSS.includes(rule) && CSS.indexOf(rule) < narrow, 'the margin rule is outside, and before, the narrow box\'s block');
  assert.match(CSS.slice(narrow), /body:not\(\[data-agent="Codex"\]\) #tools \.mode-pick \{\n\s*margin-left: 0;/, 'and none on the narrow box\'s lines, a later rule of the same weight');
  assert.ok(pageAt('pick-room.js') > pageAt('chat.js'), 'after the page has built the row');
});
