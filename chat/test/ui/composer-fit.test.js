// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for media/composer-fit.js: in a narrow message box whose buttons do not fit on the line under the model's name,
 * as in a side bar, the parts that go up to the model's line or are left out, in the Claude Code panel's order: the
 * prompt cache's minutes, the context ring and the cache's watch, the pill's last word, the / button. The order and
 * the conditions are checked on a model of the row's widths; chat.css's rules for each step, and the page's loading the
 * script, on the files.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const SCRIPT = read('media', 'composer-fit.js');

/*
 * A row `width` pixels wide inside: the model's name, the selection's pill (its last word `word` of it) and what goes
 * up on one line; +, /, the information, Focus view and sound buttons (each 28 with its gap), the ring, the cache's
 * watch with its minutes while `warm`, and the mode (its words `mode` wide besides 52 of icon, padding and send button)
 * on the other. The pill gives way down to 52 pixels, or to "3 lines" once its word is left out, before the model's
 * name does.
 */
function rowOf({ width, model = 115, ring = 28, warm = true, clock = 44, pill = 130, word = 50, mode = 46 }) {
  const buttons = 5 * 28, slash = 28;
  return (steps) => {
    const has = (s) => steps.includes(s);
    const watch = warm && !has('countdown') ? clock : 0;
    const up = model + (has('readings') ? ring + watch : 0) + (has('menu') ? slash : 0);
    const low = buttons - (has('menu') ? slash : 0) + (has('readings') ? 0 : ring + watch);
    const room = width - low;
    const modeShown = Math.max(0, Math.min(mode, room - 52));
    const least = pill ? (has('word') ? pill - word : 52) : 0;
    return { off: room < 54, modeCut: mode - modeShown, modeShown, pillCut: !!pill && up + pill - (has('word') ? word : 0) > width, modelCut: up + least > width,
      has: { countdown: warm, readings: true, word: !!pill, menu: true } };
  };
}

test('in a side bar 289 pixels wide the cache\'s minutes go first, then the ring goes up, then the pill says "3 lines"; the / button stays where it would cut the model\'s name', () => {
  assert.deepEqual(F.lower(rowOf({ width: 233 })), ['countdown', 'readings', 'word']);
  assert.deepEqual(F.lower(rowOf({ width: 233, pill: 0 })), ['countdown', 'readings', 'menu'], 'with nothing selected the model\'s line has room for the / button, and the mode keeps its words');
  assert.deepEqual(F.lower(rowOf({ width: 233, warm: false })), ['readings', 'word'], 'with the cache not warm there are no minutes to leave out');
});

test('narrower, the / button goes up as well, once the mode would lose more than half its words', () => {
  assert.deepEqual(F.lower(rowOf({ width: 184 })), ['countdown', 'readings', 'word', 'menu']);
});

test('in a box where the buttons fit under the model\'s name, as with an editor beside the chat, nothing moves', () => {
  assert.deepEqual(F.lower(rowOf({ width: 337 })), []);
  assert.deepEqual(F.lower(rowOf({ width: 337, pill: 0 })), []);
  /* The pill cut alone, with the buttons fitting, is said in fewer words. */
  assert.deepEqual(F.lower(rowOf({ width: 337, model: 230 })), ['word']);
});

test('a step that would change nothing is passed over, and each step is taken once', () => {
  const seen = [];
  const look = (steps) => { seen.push(steps.join(' ')); return { off: true, modeCut: 40, modeShown: 0, pillCut: true, has: { countdown: false, readings: true, word: false, menu: true } }; };
  assert.deepEqual(F.lower(look), ['readings', 'menu']);
  assert.deepEqual(seen, ['', 'readings', 'readings menu'], 'each look has the steps taken before it');
  assert.deepEqual(F.STEPS, ['countdown', 'readings', 'word', 'menu']);
  /* One that would put the model's line on two lines is not taken; the next one is tried. */
  const tight = (steps) => ({ off: !steps.includes('menu'), modeCut: 0, modeShown: 40, pillCut: false, upWrapped: steps.includes('readings'),
    has: { countdown: false, readings: true, word: false, menu: true } });
  assert.deepEqual(F.lower(tight), ['menu']);
  assert.equal(F.wants('readings', { off: false, modeCut: 1, modeShown: 60, has: { readings: true } }), true, 'the mode cut at all takes the ring up');
  const cutLess = { off: false, modeCut: 10, modeShown: 30, modelCut: false };
  assert.equal(F.refuses('menu', cutLess, { modelCut: true }), true, 'for a mode cut by less than half, not at the cost of the model\'s name');
  assert.equal(F.refuses('menu', cutLess, { modelCut: false }), false, 'where the name keeps its words, yes');
  assert.equal(F.refuses('menu', { ...cutLess, modeCut: 40 }, { modelCut: true }), false, 'a mode cut by more than half takes it up anyway');
  assert.equal(F.refuses('readings', { ...cutLess, off: true }, { modelCut: true }), false, 'and so does the send button off its line');
  assert.equal(F.refuses('word', cutLess, { modelCut: true }), false, 'leaving out the pill\'s word costs the name nothing');
});

test("chat.css draws each step in a narrow box: the warm minutes left out, the ring, the watch and / after the model's name and before the pill, the pill's last word left out", () => {
  const at = CSS.indexOf('@container composer (max-width: 400px) {', CSS.indexOf('@container composer (max-width: 400px) {') + 1);
  assert.ok(at > 0, 'a second set of rules for the narrow box');
  const block = CSS.slice(at, CSS.indexOf('\n}\n', at) + 2);
  assert.match(block, /#tools\[data-lowered~="countdown"\] \.cl-cache\[data-cache-window="warm"\] \{\n\s*display: none;/);
  assert.match(block, /#tools:is\(\[data-lowered~="readings"\], \[data-lowered~="menu"\]\) \.model-pill \{\n\s*order: -4;/);
  assert.match(block, /#tools\[data-lowered~="readings"\] :is\(#ring, \.cl-cache\),\n\s*body\[data-agent\] #tools\[data-lowered~="menu"\] #slashBtn \{\n\s*order: -3;/);
  assert.match(block, /#tools\[data-lowered~="word"\] #addSelection \.sel-word \{\n\s*display: none;/);
  assert.match(block, /\.model-pill \{\n\s*order: -4;\n\s*flex: 999999 1 40px;\n\s*max-width: max-content;/, 'the model\'s name takes the room its words need first, and gives way before anything leaves the line');
  assert.match(block, /#tools\[data-lowered~="word"\] \.ctx-pill \{\n\s*flex: none;/, '"3 lines" whole');
  /* The pill stays after them (-2), and the break before the buttons' line (-1) after it. */
  assert.match(CSS, /body\[data-agent\] #tools \.ctx-pill \{\n\s*order: -2;/);
  assert.match(CSS, /body\[data-agent\] #tools::before \{\n\s*content: "";\n\s*order: -1;/);
  assert.doesNotMatch(block, /#ideCtx/, "Codex's IDE context switch stays where it is");
});

test('the pill keeps its last word apart, and the page loads the script after chat.js; it leaves data-lowered out of what it watches', () => {
  const PAGE = read('media', 'chat.js');
  assert.match(PAGE, /selBtn\.replaceChildren\(`\$\{lineCount\} line\$\{lineCount === 1 \? '' : 's'\}`, el\('span', 'sel-word', ' selected'\)\);/);
  const panel = read('src', 'ui', 'chat-panel.js');
  assert.ok(panel.indexOf("media('chat.js')") < panel.indexOf("media('composer-fit.js')") && panel.indexOf("media('composer-fit.js')") > 0);
  assert.match(SCRIPT, /attributeFilter: \['hidden', 'class', 'data-cache-window', 'style'\]/);
  assert.match(SCRIPT, /const narrow = \(\) => getComputedStyle\(tools, '::before'\)\.content !== 'none';/, 'only where the narrow box\'s break is drawn');
  assert.match(SCRIPT, /if \(!narrow\(\)\) \{ set\(\[\]\); return; \}/, 'a wide box has none');
});
