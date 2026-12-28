// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The channel picker keeps the room of its widest choice to its left (media/pick-room.js, chat.css), so that another
 * choice moves none of the buttons before it; the mode picker keeps none, as the Claude Code panel's mode button is
 * only as wide as its mode's name:
 *   the room     how much wider the widest choice is than the picker as drawn, never below 0, and 0 with no choices
 *   the watch    the channel picker gets --pick-room whenever its choice changes, except on a Codex page, and the
 *                mode picker never does
 *   the sheet    chat.css makes it the channel picker's left margin on a page in the panel's look, outside the narrow
 *                box's lines, gives the mode picker no such margin, and the page loads pick-room.js after chat.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const R = require('../../media/pick-room.js');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const CSS = chatText.style();

test('the room is how much wider the widest choice is than the picker as drawn', () => {
  assert.equal(R.room([30, 52.5, 41], 30), 22.5);
  assert.equal(R.room([30, 52.5, 41], 52.5), 0, 'the widest shown: no room');
  assert.equal(R.room([30, 41], 45), 0, 'drawn wider than any choice (the plan room): none');
  assert.equal(R.room([], 30), 0);
  assert.equal(R.room([30, NaN, 41], 30), 11, 'a choice that could not be measured is left out');
  assert.equal(R.room([30, 41], 0), 0, 'a picker with no width gets none');
});

/* A select whose choices are `texts`, with the choice at index `shown` selected, each drawn as wide as its text, in a
   picker of class `kind`. */
function picker(texts, shown, kind) {
  const listeners = {};
  const style = new Map();
  const pick = { className: `mode-pick${kind === 'channel' ? ' channel-pick' : ''}`, style: { getPropertyValue: (k) => style.get(k) || '', setProperty: (k, v) => style.set(k, v) } };
  const options = texts.map((t) => ({ textContent: t, hidden: false }));
  const sel = { parentElement: pick, options, selected: shown, get selectedOptions() { return [options[this.selected]]; },
    getBoundingClientRect() { return { width: texts[this.selected].length * 7 }; }, addEventListener: (k, fn) => { listeners[k] = fn; } };
  return { sel, room: () => style.get('--pick-room'), change: () => listeners.change(), listened: () => Object.keys(listeners) };
}
/* A row of the channel picker, whose choices are `texts` with the one at `shown` selected, and of a mode picker whose
   choices are `modes`, the first selected; the document answers R.SELECTS as a page's row does: with the selects
   whose picker has the class it names. */
function row(texts, shown, agent = 'Claude Code', modes = ['Auto', 'Manual', 'Bypass permissions']) {
  const channel = picker(texts, shown, 'channel');
  const mode = picker(modes, 0, 'mode');
  const doc = { body: { dataset: { agent, look: agent === 'Codex' ? 'codex' : 'panel' } },
    querySelectorAll: (q) => [channel, mode].filter((p) => q === R.SELECTS && pickerOf(q, p.sel.parentElement.className)).map((p) => p.sel) };
  global.getComputedStyle = () => ({ maxWidth: '110px' });
  return { doc, sel: channel.sel, room: channel.room, change: channel.change, mode };
}
/* Whether selector `q`, of the form '#tools .<class> > select', picks a select whose picker has classes `classes`. */
function pickerOf(q, classes) {
  const m = /^#tools \.([\w-]+) > select$/.exec(q);
  return !!m && classes.split(' ').includes(m[1]);
}

test('the channel picker has its --pick-room set again whenever its choice changes, and the mode picker none', () => {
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
    assert.equal(r.mode.room(), undefined, 'the mode picker keeps no room, though "Bypass permissions" is wider than "Auto"');
    assert.deepEqual(r.mode.listened(), [], 'nor is it watched for another mode');
    const cx = row(['Default', 'Full access'], 0, 'Codex');
    assert.equal(R.watch(cx.doc, measure), null, 'a Codex page draws its own mode button');
    assert.equal(cx.room(), undefined);
  } finally { delete global.getComputedStyle; }
});

test('chat.css makes the room the channel picker\'s left margin outside the narrow box\'s lines, gives the mode picker none, and the page loads the script after chat.js', () => {
  const rule = '\nbody[data-look="panel"] #tools .channel-pick {\n  margin-left: var(--pick-room, 0px);\n}';
  const narrow = CSS.lastIndexOf('@container composer (max-width: 400px) or style(--fit-lines: 1) {');
  assert.ok(CSS.includes(rule) && CSS.indexOf(rule) < narrow, 'the margin rule is outside, and before, the narrow box\'s block');
  assert.match(CSS.slice(narrow), /body\[data-look="panel"\] #tools \.channel-pick \{\n\s*margin-left: 0;/, 'and none on the narrow box\'s lines, a later rule of the same weight');
  /* The mode picker, of class mode-pick inside the send group, gets no margin from the room: no rule sets a margin from
     --pick-room on a selector that picks it (.mode-pick alone, or the send group's). */
  for (const m of CSS.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{[^}]*margin-left:\s*var\(--pick-room/g)) {
    for (const sel of m[1].split(',').map((x) => x.trim().split('\n').pop().trim())) {
      assert.match(sel, /\.channel-pick\b/, `the room is a margin only of the channel picker, not of ${sel}`);
    }
  }
  assert.equal(R.SELECTS, '#tools .channel-pick > select', 'the script watches only the channel picker');
  assert.ok(pageAt('pick-room.js') > pageAt('chat.js'), 'after the page has built the row');
});
