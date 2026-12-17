// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of Codex's own buttons in the row under a Codex page's message box (media/codex-chrome.js wordsOff, drawn by
 * media/codex-chrome.css): each shows its words whole or only its icon, never a letter or two and an ellipsis, as
 * Codex's composer footer shows a control's words whole or not at all. Where the row has no room for every part whole,
 * IDE context gives its words up first, as Codex's footer gives up the words it shows by the room it has before
 * anything else, then Plan, then the approval mode; and where the row is no wider than 440px, the width at which Codex's
 * footer shows only the icons of its permissions and of its Plan, the three show their icons alone. The window step
 * cx-tl-plan reads the row of a Codex conversation in an editor tab 541 and 500 pixels wide.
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

test('where the row has no room for every part whole, IDE context gives its words up first, then Plan, then the approval mode, one at a time', () => {
  assert.equal(typeof CH.wordsOff, 'function', 'wordsOff is exported');
  assert.deepEqual(CH.WORDS_GIVE_WAY, ['ide', 'plan', 'mode']);
  const asked = [];
  const upTo = (n) => (off) => { asked.push(off.join(' ')); return off.length >= n; };
  assert.deepEqual(CH.wordsOff(upTo(0)), [], 'a row with room keeps every word');
  asked.length = 0;
  assert.deepEqual(CH.wordsOff(upTo(1)), ['ide'], 'IDE context first');
  assert.deepEqual(asked, ['', 'ide'], 'the row read again after each word given up, from none');
  assert.deepEqual(CH.wordsOff(upTo(2)), ['ide', 'plan']);
  assert.deepEqual(CH.wordsOff(upTo(3)), ['ide', 'plan', 'mode']);
  assert.deepEqual(CH.wordsOff(() => false), ['ide', 'plan', 'mode'], 'with no room even so, all of them, the model then cut short as on the other pages');
  assert.deepEqual(CH.wordsOff(upTo(2), (w) => w !== 'plan'), ['ide', 'mode'], 'a button that shows no words now (Plan off) is passed over');
  assert.deepEqual(CH.wordsOff(() => false, () => false), [], 'nothing to give up where none shows its words');
});

test('the 541px editor tab of a Codex conversation, with the row the window reads there: IDE context its icon, the approval mode its words', () => {
  /* The row's parts there (the window's readings of the row 496px wide): +, /, the context ring, the model, IDE
     context, the information, Focus view and sound buttons and the send button's group, with the gaps between them. */
  const row = 496, gap = 2;
  const parts = (off) => ({ attach: 26, slash: 26, ring: 26, model: 124, ide: off.includes('ide') ? 28 : 100, info: 26, focus: 26, sound: 26,
    mode: off.includes('mode') ? 26 : 120, send: 30 });
  const need = (off) => { const p = Object.values(parts(off)); return p.reduce((a, b) => a + b, 0) + gap * (p.length + 2); };
  const off = CH.wordsOff((o) => need(o) <= row, (w) => w !== 'plan');
  assert.deepEqual(off, ['ide'], `${need([])}px with IDE context's words, ${need(['ide'])}px without, of ${row}px`);
});

test('codex-chrome.css: given up, each shows its icon alone, the approval mode in a button as wide as the row\'s others', () => {
  const given = rule(CHROME, GIVEN);
  assert.ok(given, 'a rule for the words given up');
  assert.equal(value(given, 'display'), 'none');
  const icon = px(value(rule(CHROME, '.cx-mode .codicon'), 'width'));
  const side = px(value(rule(CHROME, 'body.cx-chrome #tools[data-cx-icons~="mode"] .cx-mode'), 'padding'), 1);
  assert.equal(2 * side + icon, px(value(rule(CSS, '.tool-btn'), 'width')), 'the approval mode as wide as the row\'s buttons');
  assert.ok(GIVEN.split(',\n').every((sel) => /(?:span:not\(\.codicon\)|\.cx-mode-words)$/.test(sel)), 'only their words: the icons stay');
});

test('codex-chrome.css: where the row is no wider than 440px, as Codex\'s footer has its permissions and its Plan, the three show their icons alone', () => {
  const narrow = atRule(CHROME, '@container tools (max-width: 440px)');
  assert.ok(narrow, 'a rule for a row no wider than 440px');
  assert.equal(value(rule(narrow, MODE), 'display'), 'none', 'the approval mode');
  assert.equal(value(rule(narrow, `${PLAN}, ${IDE}`), 'display'), 'none', 'Plan and IDE context');
  assert.equal(px(value(rule(narrow, 'body.cx-chrome #tools .cx-mode'), 'padding'), 1), 5);
  assert.ok(!atRule(CHROME, '@container tools (max-width: 460px)'), 'no wider width of its own for the approval mode');
  /* Wider, nothing but the words given up hides them. */
  const at = CHROME.indexOf(GIVEN);
  const rest = CHROME.replace(narrow, '').replace(at < 0 ? '' : CHROME.slice(at, CHROME.indexOf('}', at) + 1), '');
  assert.doesNotMatch(rest, /\.cx-mode-words[^{]*\{[^}]*display:\s*none/);
  assert.doesNotMatch(rest, /\n\s*body\.cx-chrome #tools(?:\[[^\]]*\])? #(?:planToggle|ideCtx) > span[^{]*\{[^}]*display:\s*none/);
});

test('codex-chrome.js: the row is fitted again from none whenever its width or its parts change, outside the narrow box only', () => {
  assert.match(OWN, /mark\(wordsOff\(\(off\) => \{ mark\(off\); return rowFits\(\); \}, \(w\) => shownEl\(wordsOf\[w\]\(\)\)\)\);/, 'marked on #tools from wordsOff');
  assert.match(OWN, /row\.dataset\.cxIcons = v;/);
  assert.match(OWN, /if \(cutBy\(e\) > 0\) return false;/, 'a part with its words cut short does not fit');
  assert.match(OWN, /return end <= edge \+ GRAIN \/ \(window\.devicePixelRatio \|\| 1\);/, 'nor one running past the row');
  assert.match(OWN, /mark\(\[\]\);\n\s*if \(getComputedStyle\(row, '::before'\)\.content !== 'none'\) return;/, 'from none; nothing in the narrow box');
  assert.match(OWN, /new ResizeObserver\(\(\) => \{ if \(row\.clientWidth !== width\) \{ width = row\.clientWidth; later\(\); \} \}\)\.observe\(row\);/);
  assert.match(OWN, /new MutationObserver\(later\)\.observe\(row, \{ subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: \['hidden', 'class', 'style'\] \}\);/,
    'not on data-cx-icons, which it sets');
});
