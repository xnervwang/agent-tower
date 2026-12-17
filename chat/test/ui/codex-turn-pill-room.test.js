// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill of a Codex page while it is there only for the commands the running turn runs (media/chat.js
 * marks #background data-turn-only, the host's map having nothing): it comes and goes with each of those commands, so
 * it takes only the room the row under the box already has. In the narrow box it goes up to the model's line where
 * that line has room for it, as any pill does, and is otherwise left out of the row (media/composer-fit.js marks #tools
 * data-map-off) rather than given a line of its own under the buttons; in a wider box the row is laid out without it,
 * and it shows where it then fits whole without the row taking another line, else stays out (media/codex-chrome.js
 * fitWords keeps the same mark). Each sets and clears the mark only on its own side of the narrow box's width, so the
 * two never undo each other. media/codex-chrome.css draws the mark and gives the narrow box's line under the buttons
 * only to a pill in the row.
 *
 * The window step cx-composer-steady reads the box on every frame while such a command runs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const FIT = read('media', 'composer-fit.js');
const OWN = read('media', 'codex-chrome.js');
const CHROME = read('media', 'codex-chrome.css');
const PAGE = read('media', 'chat.js');
const CSS = read('media', 'chat.css');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the first rule whose selector is exactly `sel`, at any depth of `css`, or null. */
function ruleOf(css, sel) {
  const m = new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
const decl = (body, prop) => { const m = body && new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`).exec(body); return m ? m[1].trim() : null; };
/* The text of the function or arrow `name` in `src`, from its head to the line that closes it at its own indent. */
function body(src, head) {
  const at = src.indexOf(head);
  if (at < 0) return '';
  const indent = /[ \t]*$/.exec(src.slice(src.lastIndexOf('\n', at) + 1, at))[0];
  const end = src.indexOf(`\n${indent}}`, at);
  return src.slice(at, end < 0 ? src.length : end + indent.length + 2);
}

test('the page marks the pill that is there only for the running turn\'s commands', () => {
  assert.match(PAGE, /bgEl\.toggleAttribute\('data-turn-only', !!m && !\(shown && shown\.shown === true\)\);/);
  assert.ok(PAGE.indexOf("toggleAttribute('data-turn-only'") < PAGE.indexOf('function paintMap(m, solo) {'), 'in drawMap, before the pill is painted');
});

test('codex-chrome.css: the mark takes the pill out of the row at any width, and the narrow box\'s line under the buttons is for a pill in the row', () => {
  const off = ruleOf(CHROME, 'body.cx-chrome #tools[data-map-off] > #background');
  assert.equal(decl(off, 'display'), 'none', 'out of the row');
  const top = CHROME.replace(/\n@(?:container|media) [^\n]*\{\n[^]*?\n\}\n/g, '\n');
  assert.equal(decl(ruleOf(top, 'body.cx-chrome #tools[data-map-off] > #background'), 'display'), 'none', 'at the top level, not inside a width\'s rules');
  assert.equal(decl(ruleOf(CHROME, 'body.cx-chrome #tools:not([data-map-off]):has(> #background:not([hidden]):not(.solo))'), 'padding-bottom'), '27px',
    'the line under the buttons only while the pill is in the row');
  assert.equal(ruleOf(CHROME, 'body.cx-chrome #tools:has(> #background:not([hidden]):not(.solo))'), null, 'no rule makes that line for a pill out of the row');
  assert.ok(!/data-map-off|data-turn-only/.test(CSS), 'chat.css, for every page, has no rule for either mark');
});

test('composer-fit.js: in the narrow box a passing pill that does not go up is left out of the row', () => {
  assert.match(FIT, /function fitRow\(\) \{\n\s*const box = !!map && narrow\(\);\n\s*if \(map\) mapUp\(false\);\n\s*if \(box\) mapOff\(false\);\n\s*fit\(\);\n\s*if \(box\) raiseMap\(\);\n\s*\}/,
    'the mark cleared only in the narrow box, where this file keeps it, before the row is fitted');
  const raise = body(FIT, 'function raiseMap() {');
  assert.match(raise, /const passing = map\.hasAttribute\('data-turn-only'\) && !map\.open && !map\.contains\(document\.activeElement\);/, 'not while it is open or has the keyboard');
  assert.match(raise, /m\.free\)\) \{ if \(passing\) mapOff\(true\); return; \}/, 'out where the model\'s line has no room for it');
  assert.match(raise, /mapUp\(false\);\n\s*if \(passing\) mapOff\(true\);/, 'and where up there it would cut the model\'s name or its own words');
  assert.equal((FIT.match(/mapOff\(true\)/g) || []).length, 2, 'nowhere else');
  const watched = /attributeFilter: \[([^\]]*)\]/.exec(FIT.slice(FIT.indexOf('new MutationObserver(later)')));
  assert.ok(watched && !/map-off|mapOff|turn-only/.test(watched[1]), 'neither mark fits the row again');
});

test('codex-chrome.js: in a wider box the row is laid out without a passing pill, which shows only where it then fits on the lines the row has', () => {
  const fit = body(OWN, 'const fitWords = () => {');
  assert.ok(fit, 'fitWords');
  const narrowAt = fit.indexOf("if (getComputedStyle(row, '::before').content !== 'none') return;");
  assert.ok(narrowAt > 0 && fit.indexOf('mapOff(false);') > narrowAt, 'the mark left alone in the narrow box, where composer-fit.js keeps it');
  assert.match(fit, /const passing = shownEl\(bg\) && !bg\.classList\.contains\('solo'\) && bg\.hasAttribute\('data-turn-only'\) && !bg\.open && !bg\.contains\(document\.activeElement\);\n\s*if \(passing\) mapOff\(true\);/,
    'out of the row while the row is laid out');
  assert.ok(fit.indexOf('if (passing) mapOff(true);') < fit.indexOf('rowLayout('), 'before rowLayout');
  assert.match(fit, /const high = row\.getBoundingClientRect\(\)\.height;\n\s*mapOff\(false\);\n\s*if \(row\.getBoundingClientRect\(\)\.height > high \+ 0\.5 \|\| !fits\(\)\) mapOff\(true\);/,
    'then in, unless the row grows a line for it or a part no longer fits');
  assert.match(fit, /fits = \(\) => rowFits\(true, got\.line \? 0 : ROW_KEEP\);/, 'fitting as rowLayout read the row it picked');
  const watched = /attributeFilter: \[([^\]]*)\]/.exec(OWN.slice(OWN.indexOf('new MutationObserver(later).observe(row')));
  assert.ok(watched && !/map-off|mapOff|turn-only/.test(watched[1]), 'neither mark fits the row again');
});
