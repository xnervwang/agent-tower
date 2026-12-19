// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of Codex's own buttons in the row under a Codex page's message box (media/codex-chrome.js wordsOff, drawn by
 * media/codex-chrome.css): each shows its words whole or only its icon, never a letter or two and an ellipsis, as
 * Codex's composer footer shows a control's words whole or not at all. Where the row has no room for every part whole,
 * the approval mode keeps its words where they fit, then Plan, then IDE context in the room left, as Codex's footer
 * keeps the words of its permissions and of its Plan down to a fixed width and shows IDE context's by the room it has
 * after them. Where the row is no wider than 440px, the approval mode and Plan show their icons alone, as Codex's
 * footer does at that width; IDE context shows its icon alone where the row is no wider than 325px, matching Codex's
 * footer on a page 393 pixels wide. The words give way on one line before the information, Focus view and sound
 * buttons and the context ring would go to a line under the row (rowLayout, codex-panel-cx101bar.test.js). The window
 * step cx-tl-plan reads the row of a Codex conversation in an editor tab 346 to 786 pixels wide.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const CHROME = read('media', 'codex-chrome.css');
const OWN = read('media', 'codex-chrome.js');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The body of the at-rule that starts with `head`, or null. */
function atRule(css, head) {
  const i = css.indexOf(`\n${head} {\n`);
  if (i < 0) return null;
  const end = css.indexOf('\n}\n', i);
  return css.slice(i + head.length + 4, end < 0 ? css.length : end + 1);
}
/* The declarations of every rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
const px = (v, nth = 0) => { const parts = String(v || '').split(/\s+/); const m = /^(-?\d+(?:\.\d+)?)px$/.exec(parts[nth] || ''); return m ? Number(m[1]) : NaN; };

const IDE = 'body.cx-chrome #tools #ideCtx > span:not(.codicon)';
const PLAN = 'body.cx-chrome #tools #planToggle > span:not(.codicon)';
const MODE = 'body.cx-chrome #tools .cx-mode .cx-mode-words';
const GIVEN = 'body.cx-chrome #tools[data-cx-icons~="ide"] #ideCtx > span:not(.codicon),\nbody.cx-chrome #tools[data-cx-icons~="plan"] #planToggle > span:not(.codicon),\nbody.cx-chrome #tools[data-cx-icons~="mode"] .cx-mode .cx-mode-words';

/* A row `room` pixels wide whose parts other than Codex's three take `rest`, with each of the three `words` wide with
   its words and `icon` wide with its icon alone: whether it fits with the words `off` given up. */
const rowOf = ({ room, rest, words, icon = 28 }) => (off) => rest + Object.entries(words).reduce((a, [k, w]) => a + (off.includes(k) ? icon : w), 0) <= room;

test('where the row has no room for every part whole, the approval mode keeps its words first where they fit, then Plan, then IDE context in the room left', () => {
  assert.equal(typeof CH.wordsOff, 'function', 'wordsOff is exported');
  assert.deepEqual(CH.WORDS_GIVE_WAY, ['ide', 'plan', 'mode']);
  const words = { ide: 100, plan: 60, mode: 120 };
  assert.deepEqual(CH.wordsOff(rowOf({ room: 500, rest: 200, words })), [], 'a row with room keeps every word');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 440, rest: 200, words })), ['ide'], 'IDE context gives its words up first');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 400, rest: 200, words })), ['ide', 'plan'], 'then Plan');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 340, rest: 200, words })), ['ide', 'mode'], 'where the mode\'s words do not fit even alone, Plan\'s in the room left');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 300, rest: 200, words })), ['ide', 'plan', 'mode'], 'with no room for any, all of them, the model then cut short as on the other pages');
  /* Plan off, as in most conversations: IDE context and the approval mode only. */
  const noPlan = { ide: 100, mode: 120 };
  const planOff = (w) => w !== 'plan';
  assert.deepEqual(CH.wordsOff(rowOf({ room: 400, rest: 200, words: noPlan }), planOff), ['ide'], 'the mode\'s words where they fit, IDE context its icon');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 340, rest: 200, words: noPlan }), planOff), ['mode'], 'where the mode\'s words do not fit even alone, IDE context\'s in the room left');
  const asked = [];
  CH.wordsOff((off) => { asked.push(off.join(' ')); return false; });
  assert.deepEqual(asked, ['', 'ide plan', 'ide mode', 'plan mode'], 'the row read as it is, then with each word kept in turn, the mode\'s first');
  assert.deepEqual(CH.wordsOff(() => false, () => false), [], 'nothing to give up where none shows its words');
});

test('the 541 and 500px editor tabs of a Codex conversation, with the rows the window reads there, on one line', () => {
  /* The row's parts as the window step cx-tl-plan reads them with the model "GPT Test Medium": the model 106.9px, IDE
     context 95.9px with its words and 28 as its icon, the approval mode 111.9px with its words and 30 as its icon, as
     Codex's permissions button, and the rest (+, /, the context ring, the information, Focus view and sound buttons, the
     send button and the gaps between them), 522.7px in all on one line, which the window reads as 522.8 (a row of 741px
     with 218.2 between its groups). That is more than the row is wide in a 541px tab (496px) or a 566px one (521px),
     so the row gives up words on its one line: IDE context's there, the approval mode's in a 500px tab (455px), where
     the mode's words alone leave too little room. One line needs the official panel's 8px between its groups as well
     (codex-panel-cx101row.test.js). */
  const gap = 2;
  const parts = (line, off) => ({ attach: 26, slash: 26, model: 106.9, ide: off.includes('ide') ? 28 : 95.9, mode: off.includes('mode') ? 30 : 111.9, send: 28,
    ...(line ? {} : { ring: 26, info: 26, focus: 26, sound: 26 }) });
  const need = (line, off) => { const p = Object.values(parts(line, off)); return Math.round((p.reduce((a, b) => a + b, 0) + gap * (p.length + 2)) * 10) / 10; };
  const at = (row) => CH.rowLayout((line, o) => (line ? need(true, o) <= row : row - need(false, o) >= CH.ROW_KEEP), (w) => w !== 'plan');
  assert.equal(need(false, []), 522.7, 'the parts on one line, as the window reads them');
  assert.deepEqual(at(496), { line: false, off: ['ide'] }, `541: one line of ${need(false, ['ide'])}px of 496, IDE context its icon (${need(false, [])}px with every word)`);
  assert.deepEqual(at(455), { line: false, off: ['mode'] }, `500: one line of ${need(false, ['mode'])}px of 455, the approval mode its icon`);
  assert.deepEqual(at(521), { line: false, off: ['ide'] }, '566: one line, IDE context its icon');
  assert.deepEqual(at(741), { line: false, off: [] }, '786: one line, every word');
  assert.deepEqual(at(360), { line: true, off: ['ide'] }, `a row of 360px: no room on one line even for their icons alone (${need(false, ['ide', 'mode'])}px), so the line under it, where the approval mode has room for its words (${need(true, ['ide'])}px)`);
});

test('codex-chrome.css: a button whose words are hidden shows its icon alone, the approval mode in a button 30px wide as Codex\'s permissions button', () => {
  const given = rule(CHROME, GIVEN);
  assert.ok(given, 'a rule for the words given up');
  assert.equal(value(given, 'display'), 'none');
  const icon = px(value(rule(CHROME, '.cx-mode .cx-mode-mark'), 'width'));
  const side = px(value(rule(CHROME, '.cx-mode'), 'padding'), 1) + px(value(rule(CHROME, '.cx-mode'), 'border'));
  assert.equal(rule(CHROME, 'body.cx-chrome #tools[data-cx-icons~="mode"] .cx-mode'), null, 'the same padding as with its words');
  assert.equal(2 * side + icon, 30, 'the approval mode 30px wide, as Codex\'s');
  assert.ok(GIVEN.split(',\n').every((sel) => /(?:span:not\(\.codicon\)|\.cx-mode-words)$/.test(sel)), 'only their words: the icons stay');
});

test('codex-chrome.css: the approval mode and Plan show their icons alone where the row is no wider than 440px, as in Codex\'s footer, and IDE context at 325px', () => {
  const narrow = atRule(CHROME, '@container tools (max-width: 440px)');
  assert.ok(narrow, 'a rule for a row no wider than 440px');
  assert.equal(value(rule(narrow, MODE), 'display'), 'none', 'the approval mode');
  assert.equal(value(rule(narrow, PLAN), 'display'), 'none', 'Plan');
  const narrower = atRule(CHROME, '@container tools (max-width: 325px)');
  assert.equal(value(rule(narrower, IDE), 'display'), 'none', 'IDE context');
  assert.equal(rule(narrow, 'body.cx-chrome #tools .cx-mode'), null, 'the button keeps its own padding there');
  assert.ok(!atRule(CHROME, '@container tools (max-width: 460px)'), 'no wider width of its own for the approval mode');
  /* Wider, nothing but the words given up hides them. */
  const at = CHROME.indexOf(GIVEN);
  const rest = CHROME.replace(narrow, '').replace(narrower, '').replace(at < 0 ? '' : CHROME.slice(at, CHROME.indexOf('}', at) + 1), '');
  assert.doesNotMatch(rest, /\.cx-mode-words[^{]*\{[^}]*display:\s*none/);
  assert.doesNotMatch(rest, /\n\s*body\.cx-chrome #tools(?:\[[^\]]*\])? #(?:planToggle|ideCtx) > span[^{]*\{[^}]*display:\s*none/);
});

test('codex-chrome.js: the row is fitted again from none whenever its width or its parts change, outside the narrow box only', () => {
  assert.match(OWN, /const got = rowLayout\(\(line, off\) => \{ markLine\(line\); mark\(off\); return rowFits\(true, line \? 0 : keep\); \}, has\);\n\s*markLine\(got\.line\);\n\s*mark\(got\.off\);/, 'marked on #tools from rowLayout, which gives the words up as wordsOff does');
  assert.match(OWN, /row\.dataset\.cxIcons = v;/);
  assert.match(OWN, /if \(cutBy\(e\) > 0\) return false;/, 'a part with its words cut short does not fit');
  assert.match(OWN, /return end <= edge \+ GRAIN \/ \(window\.devicePixelRatio \|\| 1\);/, 'nor one running past the row');
  assert.match(OWN, /mark\(\[\]\);\n\s*markLine\(false\);\n\s*if \(getComputedStyle\(row, '::before'\)\.content !== 'none'\) return;/, 'from none; nothing in the narrow box');
  assert.match(OWN, /new ResizeObserver\(\(\) => \{\n\s*if \(outOfPage\(\) \|\| \(row\.clientWidth === width && !missed\)\) return;\n\s*width = row\.clientWidth;\n\s*if \(missed\) fitWords\(\); else later\(\);\n\s*\}\)\.observe\(row\);/);
  assert.match(OWN, /new MutationObserver\(fitWords\)\.observe\(row, \{ subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: \['hidden', 'class', 'style'\] \}\);/,
    'at once, in the observer\'s microtask; not on data-cx-icons, which it sets');
});
