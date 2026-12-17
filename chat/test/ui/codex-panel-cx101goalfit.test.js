// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill on a Codex page ("goal paused", "goal blocked") in the narrow box, where the model's name has a
 * line of its own over the buttons: it goes up to the right end of that line, last, where the line has room left for
 * it whole once the parts that go up there have gone, so that the row keeps two lines, as Codex's composer footer
 * keeps its pill on a line with its other parts (media/composer-fit.js marks #tools data-map-up, media/codex-chrome.css
 * draws it); where that line has no room for it, as in a side bar 262 pixels wide, it keeps its line under the buttons.
 * Claude Code and OpenCode pages are fitted as before: neither is marked, and chat.css has no rule for the mark.
 *
 * The window step cx-goalpill reads the same row in a window at 262, 346 and 393 pixels.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const F = require('../../media/composer-fit.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const FIT = read('media', 'composer-fit.js');
const CHROME = read('media', 'codex-chrome.css');
const CSS = read('media', 'chat.css');

/* The declarations of the first rule whose selector is exactly `sel`, as one string, or null. */
function ruleOf(css, sel) {
  const at = css.indexOf(`${sel} {`);
  if (at < 0) return null;
  const open = css.indexOf('{', at), close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}
const decl = (body, prop) => {
  const m = body && new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+);`).exec(body);
  return m ? m[1].trim() : null;
};
/* codex-chrome.css's narrow box block for the pill, from its head to its closing brace. */
function pillBlock() {
  const head = '\n@container composer (max-width: 400px) {\n';
  const at = CHROME.indexOf(head, CHROME.indexOf('/* The agent map\'s pill'));
  assert.ok(at >= 0, 'the narrow box\'s rules for the pill');
  return CHROME.slice(at, CHROME.indexOf('\n}\n', at));
}
const PILL = '#background:not([hidden]):not(.solo)';

test('the pill goes up where the model\'s line has room left for it whole, and not where it has not', () => {
  /* As a window reads the row with "GPT Test Medium" and "goal blocked" (90px with its margins, 2px between parts):
     the model's line 289px inside the row on a page 346 pixels wide, with the name and IDE context's icon (about 142px);
     326px on one 393 wide, IDE context with its words (about 210px); 205px on one 262 wide, the context ring gone up too
     (about 182px). */
  assert.equal(F.mapFits(92, 289 - 142), true, '346px: room for the pill on the model\'s line');
  assert.equal(F.mapFits(92, 326 - 210), true, '393px: room for the pill on the model\'s line');
  assert.equal(F.mapFits(92, 205 - 182), false, '262px: no room, the pill keeps its line under the buttons');
  assert.equal(F.mapFits(92, 92), true, 'room to the pixel is room');
  assert.equal(F.mapFits(92, 91.5), false, 'half a pixel short is not');
  assert.equal(F.mapFits(0, 200), false, 'no pill shown, nothing goes up');
});

test('composer-fit.js marks the pill up only on a Codex page, last, from a row read without the mark', () => {
  assert.match(FIT, /const map = squeezes \? null : document\.getElementById\('background'\);/, 'the pill read on a Codex page only');
  assert.match(FIT, /function fitRow\(\) \{\n\s*if \(map\) mapUp\(false\);\n\s*fit\(\);\n\s*if \(map && narrow\(\)\) raiseMap\(\);\n\s*\}/,
    'the mark taken off before the row is fitted, and the pill up after the steps, in the narrow box only');
  assert.match(FIT, /\(window\.requestAnimationFrame \|\| \(\(f\) => setTimeout\(f, 16\)\)\)\(fitRow\);/, 'each fitting goes through it');
  assert.match(FIT, /const m = look\(\(tools\.dataset\.lowered \|\| ''\)\.split\(' '\)\.filter\(Boolean\)\);/, 'the model\'s line read with the steps fit() took');
  assert.ok(!/mapUp|raiseMap/.test(FIT.slice(FIT.indexOf('function fit() {'), FIT.indexOf('function fitRow() {'))), 'fit() itself, which every page runs, is as it was');
  assert.equal((FIT.match(/mapUp\(true\)/g) || []).length, 1, 'one place puts it up');
  assert.match(FIT, /F\.mapFits\(b\.width \+ px\(c\.marginLeft\) \+ px\(c\.marginRight\) \+ px\(getComputedStyle\(tools\)\.columnGap\), m\.free\)/, 'its width, margins and the gap against the line\'s room');
  assert.match(FIT, /free = edge - end;/, 'the line\'s room past its last part, without the selection pill\'s give');
  assert.match(FIT, /cutBy\(model\) > before \|\| overflow\(map\.querySelector\('summary'\)\) > 0\) mapUp\(false\)/, 'back down where it cuts the model\'s name or its own words');
  const watched = /attributeFilter: \[([^\]]*)\]/.exec(FIT.slice(FIT.indexOf('new MutationObserver(later)')));
  assert.ok(watched && !/map-up|mapUp/.test(watched[1]), 'its own mark does not fit the row again');
  assert.ok(!/data-map-up/.test(CSS), 'chat.css, for every page, has no rule for the mark');
});

test('codex-chrome.css: the pill up at the right end of the model\'s line, after IDE context and the ring; else its own line', () => {
  const narrow = pillBlock();
  const own = ruleOf(narrow, `body.cx-chrome #tools > ${PILL}`);
  assert.equal(decl(own, 'position'), 'absolute', 'unmarked, a line of its own under the buttons, as before');
  const up = ruleOf(narrow, `body.cx-chrome #tools[data-map-up] > ${PILL}`);
  assert.ok(up, 'a rule for the pill gone up');
  assert.equal(decl(up, 'position'), 'static', 'in the row');
  assert.equal(decl(up, 'margin-left'), 'auto', 'at the line\'s right end');
  const row = ruleOf(narrow, `body.cx-chrome #tools[data-map-up]:has(> ${PILL})`);
  const base = decl(ruleOf(CSS, '\n#tools'), 'padding').split(/\s+/);
  assert.equal(decl(row, 'padding-bottom'), base[2] || base[0], 'no line under the buttons: the row\'s own padding (chat.css)');
  /* Not lowered: the model's line is what has an order under the break's (chat.css, -1). */
  const parts = Number(decl(ruleOf(narrow, 'body.cx-chrome #tools[data-map-up]:not([data-lowered]) :is(.model-pill, .ctx-pill, #ideCtx)'), 'order'));
  assert.ok(parts < Number(decl(up, 'order')) && Number(decl(up, 'order')) < -1, 'the model\'s name and IDE context first, the pill after them, all before the break');
  /* Lowered: the model's line is what has an order over the break's (chat.css, 1), the ring 3, IDE context 4. */
  const lowered = Number(decl(ruleOf(narrow, `body.cx-chrome #tools[data-map-up][data-lowered] > ${PILL}`), 'order'));
  const ide = Number(decl(ruleOf(CHROME, 'body.cx-chrome #tools[data-lowered] #ideCtx'), 'order'));
  const ring = Number(decl(ruleOf(CSS, '  body[data-agent] #tools[data-lowered~="readings"] :is(#ring, .cl-cache),\n  body[data-agent] #tools[data-lowered~="menu"] :is(#slashBtn, #historyBtn, #infoBtn, #focusBtn, #sound, #subBtn)'), 'order'));
  assert.ok(lowered > ide && ide > ring && ring > 1, `lowered, the pill (${lowered}) after IDE context (${ide}) and the ring (${ring})`);
});
