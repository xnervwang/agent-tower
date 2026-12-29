// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The agent map's pill on a Codex page while it is there only for the running turn's commands (media/chat.js marks
 * #background data-turn-only when the host's map has nothing): it comes and goes with each of those commands, so it
 * takes only the room the row under the box already has. In the narrow box it goes up to the model's line where that
 * line has room for it, as any pill does, and is otherwise left out of the row (media/composer-fit.js marks #tools
 * data-map-off) rather than given a line of its own over the model's. In a wider box the row is laid out without it,
 * and it is put back only if it then fits whole without the row taking another line (media/codex-chrome.js fitWords
 * keeps the same mark). Each file sets and clears the mark only on its own side of the narrow box's width, so the two
 * never undo each other. media/codex-chrome.css draws the mark and, in the narrow box, gives a line of its own only to
 * a pill in the row: a line over the model's, so that the buttons' line stays at the box's foot.
 *
 * A pill the host's map has of its own ("goal paused", "1 terminal"), whose words those commands lengthen ("1 terminal
 * · goal paused", "2 terminals"), carries both versions (chat.js: its summary's .cx-pill-all and .cx-pill-own). The row
 * is laid out with the shorter words (#tools data-turn-off, which codex-chrome.css draws). The longer words come back
 * in the narrow box only if the pill lands in the same place with them and they are not cut, and in a wider box only if
 * they fit without the row taking another line.
 *
 * The window step cx-composer-steady reads the box on every frame while such a command runs.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const FIT = read('media', 'composer-fit.js');
const OWN = read('media', 'codex-chrome.js');
const CHROME = read('media', 'codex-chrome.css');
const PAGE = chatText.script();
const CSS = chatText.style();

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of the first rule whose selector is exactly `sel`, at any depth of `css`, or null. */
function ruleOf(css, sel) {
  const m = new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
const decl = (body, prop) => { const m = body && new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`).exec(body); return m ? m[1].trim() : null; };
/* The text of the function or arrow in `src` that starts at `head`, up to the line that closes it at its own indent. */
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

test('codex-chrome.css: the data-map-off mark takes the pill out of the row at any width, and in the narrow box only a pill in the row gets a line over the model\'s', () => {
  const off = ruleOf(CHROME, 'body.cx-chrome #tools[data-map-off] > #background');
  assert.equal(decl(off, 'display'), 'none', 'out of the row');
  const top = CHROME.replace(/\n@(?:container|media) [^\n]*\{\n[^]*?\n\}\n/g, '\n');
  assert.equal(decl(ruleOf(top, 'body.cx-chrome #tools[data-map-off] > #background'), 'display'), 'none', 'at the top level, not inside a width\'s rules');
  assert.equal(decl(ruleOf(CHROME, 'body.cx-chrome #tools:not([data-map-off]):has(> #background:not([hidden]):not(.solo))'), 'padding-top'), '22px',
    'room at the row\'s top for that line, only while the pill is in the row');
  assert.equal(ruleOf(CHROME, 'body.cx-chrome #tools:has(> #background:not([hidden]):not(.solo))'), null, 'no rule makes that line for a pill out of the row');
  assert.ok(!/data-map-off|data-turn-only/.test(CSS), 'chat.css, for every page, has no rule for either mark');
});

test('composer-fit.js: in the narrow box a passing pill that does not go up is left out of the row', () => {
  assert.match(FIT, /function fitRow\(\) \{\n\s*boxWait = false;\n\s*if \(outOfPage\(\)\) \{ queued = false; missed = true; return; \}\n\s*missed = false;\n\s*const box = !!map && narrow\(\);\n\s*if \(map\) mapUp\(false\);\n\s*if \(box\) \{ mapOff\(false\); turnOff\(false\); \}\n\s*fit\(\);\n\s*if \(box\) raiseMap\(\);\n\s*menuAfterFit\(\);\n\s*\}/,
    'the marks cleared before the row is fitted, in the narrow box only, where this file keeps them');
  const lift = body(FIT, 'function liftMap() {');
  assert.match(lift, /m\.free\)\) return false;/, 'not up where the model\'s line has no room for it');
  assert.match(lift, /mapUp\(false\);\n\s*return false;/, 'nor where, on that line, it would cut the model\'s name or its own words');
  const raise = body(FIT, 'function raiseMap() {');
  assert.match(raise, /const hold = !map\.open && !map\.contains\(document\.activeElement\);/, 'not while it is open or has the keyboard');
  assert.match(raise, /const up = liftMap\(\);\n\s*if \(!up && hold && map\.hasAttribute\('data-turn-only'\)\) mapOff\(true\);/, 'left out of the row where it does not go up');
  assert.equal((FIT.match(/mapOff\(true\)/g) || []).length, 1, 'nowhere else');
  const watched = /attributeFilter: \[([^\]]*)\]/.exec(FIT.slice(FIT.indexOf('new MutationObserver(now)')));
  assert.ok(watched && !/map-off|mapOff|turn-only/.test(watched[1]), 'neither mark fits the row again');
});

test('codex-chrome.js: in a wider box the row is laid out without a passing pill, which is put back only if it then fits on the row\'s lines', () => {
  const fit = body(OWN, 'const fitWords = () => {');
  assert.ok(fit, 'fitWords');
  const narrowAt = fit.indexOf("if (getComputedStyle(row, '::before').content !== 'none') {");
  assert.ok(narrowAt > 0 && fit.indexOf('return;', narrowAt) < fit.indexOf('mapOff(false);') && fit.indexOf('mapOff(false);') > narrowAt, 'the mark left alone in the narrow box, where composer-fit.js keeps it');
  assert.match(fit, /const hold = shownEl\(bg\) && !bg\.classList\.contains\('solo'\) && !bg\.open && !bg\.contains\(document\.activeElement\);\n\s*const passing = hold && bg\.hasAttribute\('data-turn-only'\);/,
    'not while it is open or has the keyboard');
  assert.match(fit, /if \(passing\) mapOff\(true\);/, 'taken out while the row is laid out');
  assert.ok(fit.indexOf('if (passing) mapOff(true);') < fit.indexOf('rowLayout('), 'before rowLayout');
  assert.match(fit, /const put = passing \? mapOff : turnOff;\n\s*const high = row\.getBoundingClientRect\(\)\.height;\n\s*put\(false\);\n\s*if \(row\.getBoundingClientRect\(\)\.height > high \+ 0\.5 \|\| !fits\(\)\) put\(true\);/,
    'then in, unless the row grows a line for it or a part no longer fits');
  assert.match(fit, /fits = \(\) => rowFits\(true, got\.line \? 0 : keep\);/, 'fits() judges the row by the same rule rowLayout used for the layout it picked');
  const watched = /attributeFilter: \[([^\]]*)\]/.exec(OWN.slice(OWN.indexOf('new MutationObserver(fitWords).observe(row')));
  assert.ok(watched && !/map-off|mapOff|turn-only|turn-off|turnOff/.test(watched[1]), 'no mark fits the row again');
});

test('when the running turn\'s commands lengthen the words of a pill the host\'s map has, the page also gives it its words without them', () => {
  const C = require('../../media/composer');
  const map = (o) => ({ shown: true, me: { title: 'T', dot: 'working' }, background: [], detached: [], runs: [], subagents: [], ...o });
  assert.deepEqual([C.mapSummary(map({ goal: { status: 'paused' } }), 'Codex', 1), C.mapSummary(map({ goal: { status: 'paused' } }), 'Codex', 0)], ['1 terminal · goal paused', 'goal paused']);
  assert.deepEqual([C.mapSummary(map({ background: [{}] }), 'Codex', 1), C.mapSummary(map({ background: [{}] }), 'Codex', 0)], ['2 terminals', '1 terminal']);
  assert.match(PAGE, /if \(CH && inTurn > 0 && !solo && !bgEl\.hasAttribute\('data-turn-only'\)\) \{\n\s*const own = C\.mapSummary\(m, AGENT, 0, failures\);\n\s*if \(own !== words\) shown = \[el\('span', 'cx-pill-all', words\), el\('span', 'cx-pill-own', own\)\];\n\s*\}/,
    'on a Codex page only, while the turn runs commands, for a pill the host\'s map has');
  assert.ok(PAGE.indexOf("el('span', 'cx-pill-own', own)") > PAGE.indexOf("C.mapSummary(m, AGENT, inTurn, failures);")
    && PAGE.indexOf("el('span', 'cx-pill-own', own)") < PAGE.indexOf('window.KeepDrawn.keep(bgSum, shown);')
    && PAGE.indexOf('window.KeepDrawn.keep(bgSum, shown);') < PAGE.indexOf('if (CT) CT.pillTip(bgSum, PILL_TITLE[dot]);'), 'once its words and their tooltip are written');
  assert.equal(decl(ruleOf(CHROME, 'body.cx-chrome #background > summary > .cx-pill-own,\nbody.cx-chrome #tools[data-turn-off] > #background > summary > .cx-pill-all'), 'display'), 'none',
    'codex-chrome.css: the longer words, unless the row is marked');
  assert.equal(decl(ruleOf(CHROME, 'body.cx-chrome #tools[data-turn-off] > #background > summary > .cx-pill-own'), 'display'), 'inline', 'the shorter ones where the row is marked');
  assert.ok(!/cx-pill-own|cx-pill-all|data-turn-off/.test(CSS), 'chat.css, for every page, has no rule for them');
});

test('composer-fit.js and codex-chrome.js place that pill with its shorter words, and give it its longer ones where they move nothing', () => {
  const raise = body(FIT, 'function raiseMap() {');
  assert.match(raise, /const longer = hold && !!sum && !!sum\.querySelector\(':scope > \.cx-pill-own'\);\n\s*if \(longer\) turnOff\(true\);\n\s*const up = liftMap\(\);/,
    'narrow box: placed with its shorter words first');
  assert.match(raise, /if \(!longer\) return;\n\s*turnOff\(false\);\n\s*mapUp\(false\);\n\s*if \(liftMap\(\) === up && overflow\(sum\) === 0\) return;\n\s*mapUp\(up\);\n\s*turnOff\(true\);/,
    'and gets the longer ones back only if it lands in the same place with them and they are not cut');
  const watched = /attributeFilter: \[([^\]]*)\]/.exec(FIT.slice(FIT.indexOf('new MutationObserver(now)')));
  assert.ok(watched && !/turn-off|turnOff/.test(watched[1]), 'the mark does not fit the row again');
  const fit = body(OWN, 'const fitWords = () => {');
  const narrowAt = fit.indexOf("if (getComputedStyle(row, '::before').content !== 'none') {");
  assert.ok(narrowAt > 0 && fit.indexOf('return;', narrowAt) < fit.indexOf('turnOff(false);') && fit.indexOf('turnOff(false);') > narrowAt, 'wider box: the mark left alone in the narrow box, where composer-fit.js keeps it');
  assert.match(fit, /const longer = hold && !passing && !!bg\.querySelector\(':scope > summary > \.cx-pill-own'\);/);
  assert.ok(fit.indexOf('if (longer) turnOff(true);') > 0 && fit.indexOf('if (longer) turnOff(true);') < fit.indexOf('rowLayout('), 'the row laid out with the shorter words');
  assert.match(fit, /if \(!passing && !longer\) return;/, 'then tries the longer ones the way it tries a passing pill');
});
