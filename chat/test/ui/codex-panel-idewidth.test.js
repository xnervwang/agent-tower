// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of Codex's own buttons in the row under a Codex page's message box (media/codex-chrome.js wordsOff, drawn by
 * media/codex-chrome.css): each shows its words whole or only its icon, never a letter or two and an ellipsis, as
 * Codex's composer footer shows a control's words whole or not at all. Where the row has no room for every part whole,
 * the model's name is cut short first, then Plan keeps its words where they fit, then IDE context in the room left, as
 * Codex's footer shows IDE context's by the room it has; the approval mode keeps its words in a row wider than 440px,
 * the width at which Codex's footer shows only the icons of its permissions and of its Plan, where it and Plan show
 * their icons alone. The window step cx-tl-plan reads the row of a Codex conversation in an editor tab 346 to 786
 * pixels wide.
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
const GIVEN = 'body.cx-chrome #tools[data-cx-icons~="ide"] #ideCtx > span:not(.codicon),\nbody.cx-chrome #tools[data-cx-icons~="plan"] #planToggle > span:not(.codicon)';

/* A row `room` pixels wide whose parts other than Codex's three take `rest`, with each of the three `words` wide with
   its words and `icon` wide with its icon alone: whether it fits with the words `off` given up. */
const rowOf = ({ room, rest, words, icon = 28 }) => (off) => rest + Object.entries(words).reduce((a, [k, w]) => a + (off.includes(k) ? icon : w), 0) <= room;

test('where the row has no room for every part whole, Plan keeps its words first where they fit, then IDE context in the room left', () => {
  assert.equal(typeof CH.wordsOff, 'function', 'wordsOff is exported');
  assert.deepEqual(CH.WORDS_GIVE_WAY, ['ide', 'plan']);
  const words = { ide: 100, plan: 60 };
  assert.deepEqual(CH.wordsOff(rowOf({ room: 400, rest: 200, words })), [], 'a row with room keeps every word');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 330, rest: 200, words })), ['ide'], 'IDE context gives its words up first');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 300, rest: 200, words: { ide: 60, plan: 120 } })), ['plan'], 'where Plan\'s words do not fit even alone, IDE context\'s in the room left');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 250, rest: 200, words })), ['ide', 'plan'], 'with no room for any, both');
  const planOff = (w) => w !== 'plan';
  assert.deepEqual(CH.wordsOff(rowOf({ room: 300, rest: 200, words: { ide: 100 } }), planOff), [], 'Plan off: IDE context\'s words where they fit');
  assert.deepEqual(CH.wordsOff(rowOf({ room: 290, rest: 200, words: { ide: 100 } }), planOff), ['ide'], 'its icon where they do not');
  const asked = [];
  CH.wordsOff((off) => { asked.push(off.join(' ')); return false; });
  assert.deepEqual(asked, ['', 'ide', 'plan'], 'the row read as it is, then with each word kept in turn, Plan\'s first');
  assert.deepEqual(CH.wordsOff(() => false, () => false), [], 'nothing to give up where none shows its words');
});

test('the 541 and 500px editor tabs of a Codex conversation, with the rows the window reads there', () => {
  /* The row's parts as the window reads them with the model "GPT Test Medium" (106px, cut down to its 40px least):
     IDE context 96px with its words, the approval mode 122px with its words in a row wider than 440px. */
  const gap = 2;
  const parts = (off) => ({ attach: 26, slash: 26, ring: 26, model: 40, ide: off.includes('ide') ? 28 : 96, info: 26, focus: 26, sound: 26,
    mode: 122, send: 30 });
  const need = (off) => { const p = Object.values(parts(off)); return p.reduce((a, b) => a + b, 0) + gap * (p.length + 2); };
  const at = (row) => CH.wordsOff((o) => need(o) <= row, (w) => w !== 'plan');
  assert.deepEqual(at(496), [], `541: both words, the model's name cut short (${need([])}px of 496)`);
  assert.deepEqual(at(455), ['ide'], `500: IDE context its icon, the approval mode's words kept (${need([])}px of 455 with both)`);
});

test('codex-chrome.css: given up, each shows its icon alone; the approval mode as wide as the row\'s others at 440px and below', () => {
  const given = rule(CHROME, GIVEN);
  assert.ok(given, 'a rule for the words given up');
  assert.equal(value(given, 'display'), 'none');
  const icon = px(value(rule(CHROME, '.cx-mode .codicon'), 'width'));
  const side = px(value(rule(atRule(CHROME, '@container tools (max-width: 440px)'), 'body.cx-chrome #tools .cx-mode'), 'padding'), 1);
  assert.equal(2 * side + icon, px(value(rule(CSS, '.tool-btn'), 'width')), 'the approval mode as wide as the row\'s buttons');
  assert.ok(GIVEN.split(',\n').every((sel) => /span:not\(\.codicon\)$/.test(sel)), 'only their words: the icons stay');
});

test('codex-chrome.css: where the row is no wider than 440px, as Codex\'s footer has its permissions and its Plan, those two show their icons alone', () => {
  const narrow = atRule(CHROME, '@container tools (max-width: 440px)');
  assert.ok(narrow, 'a rule for a row no wider than 440px');
  assert.equal(value(rule(narrow, MODE), 'display'), 'none', 'the approval mode');
  assert.equal(value(rule(narrow, PLAN), 'display'), 'none', 'Plan');
  assert.ok(!rule(narrow, IDE) && !rule(narrow, `${PLAN}, ${IDE}`), 'not IDE context');
  assert.equal(px(value(rule(narrow, 'body.cx-chrome #tools .cx-mode'), 'padding'), 1), 5);
  assert.ok(!atRule(CHROME, '@container tools (max-width: 460px)'), 'no wider width of its own for the approval mode');
  /* Wider, nothing hides the mode's words, and only the words given up and the 325px row hide the switches'. */
  const at = CHROME.indexOf(GIVEN);
  const rest = CHROME.replace(narrow, '').replace(atRule(CHROME, '@container tools (max-width: 325px)') || '', '')
    .replace(at < 0 ? '' : CHROME.slice(at, CHROME.indexOf('}', at) + 1), '');
  assert.doesNotMatch(rest, /\.cx-mode-words[^{]*\{[^}]*display:\s*none/);
  assert.doesNotMatch(rest, /\n\s*body\.cx-chrome #tools(?:\[[^\]]*\])? #(?:planToggle|ideCtx) > span[^{]*\{[^}]*display:\s*none/);
});

test('codex-chrome.js: the row is fitted again from none whenever its width or its parts change, the narrow box too', () => {
  assert.match(OWN, /mark\(wordsOff\(\(off\) => \{ mark\(off\); return rowFits\(\); \}, \(w\) => shownEl\(wordsOf\[w\]\(\)\)\)\);/, 'marked on #tools from wordsOff');
  assert.match(OWN, /row\.dataset\.cxIcons = v;/);
  assert.match(OWN, /cutBy\(e\) > 0\) return false;/, 'a part with its words cut short does not fit');
  assert.match(OWN, /end <= edge \+ GRAIN \/ \(window\.devicePixelRatio \|\| 1\);/, 'nor one running past the row');
  assert.match(OWN, /mark\(\[\]\);\n\s*mark\(wordsOff\(/, 'from none');
  assert.match(OWN, /new ResizeObserver\(\(\) => \{ if \(row\.clientWidth !== width\) \{ width = row\.clientWidth; later\(\); \} \}\)\.observe\(row\);/);
  assert.match(OWN, /new MutationObserver\(later\)\.observe\(row, \{ subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: \['hidden', 'class', 'style'\] \}\);/,
    'not on data-cx-icons, which it sets');
});
