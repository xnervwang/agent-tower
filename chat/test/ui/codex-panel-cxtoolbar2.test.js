// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approval mode and IDE context in the row under a Codex page's message box give their words up at the widths
 * Codex's composer footer, with Codex Plus, gives them up at: the approval mode its icon alone in a row no wider than
 * 440px and its words whole in a wider one whatever else gives way, the model's name cut short first as on the other
 * pages; IDE context its icon alone in a row no wider than 325px (a page about 370px wide, between Codex's 346 and 393)
 * and its words where they fit wider, in the narrow box too; neither ever cut short. The window step cx-tl-plan reads
 * the row at pages 346 to 786 pixels wide, in an editor tab and in the side bar.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');

const ROOT = path.join(__dirname, '..', '..');
const CHROME = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function atRule(css, head) {
  const i = css.indexOf(`\n${head} {\n`);
  if (i < 0) return null;
  const end = css.indexOf('\n}\n', i);
  return css.slice(i + head.length + 4, end < 0 ? css.length : end + 1);
}
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)[ \\t]*${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;\\n]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].trim() : null;
}
const IDE = 'body.cx-chrome #tools #ideCtx > span:not(.codicon)';
const PLAN = 'body.cx-chrome #tools #planToggle > span:not(.codicon)';
const MODE = 'body.cx-chrome #tools .cx-mode .cx-mode-words';

test('the approval mode is not among the words given up for room: only Plan, then IDE context', () => {
  assert.deepEqual(CH.WORDS_GIVE_WAY, ['ide', 'plan']);
  assert.doesNotMatch(CHROME, /data-cx-icons~="mode"/, 'no rule hides the approval mode\'s words for room');
  /* The row's parts as the window reads them in a 500px editor tab (row 455px, the model "GPT Test Medium" 106px, cut
     down to its 40px least): the approval mode's words kept, IDE context's given up; at 541 (496px) both kept. */
  const parts = (off, model) => [26, 26, 26, model, off.includes('ide') ? 28 : 96, 26, 26, 26, 122, 30];
  const need = (off) => { const p = parts(off, 40); return p.reduce((a, b) => a + b, 0) + 2 * (p.length + 2); };
  const at = (row) => CH.wordsOff((o) => need(o) <= row, (w) => w !== 'plan');
  assert.deepEqual(at(455), ['ide'], `500: ${need([])}px with IDE context's words of 455`);
  assert.deepEqual(at(496), [], `541: ${need([])}px of 496`);
});

test('codex-chrome.css: the approval mode\'s words go at 440px and below only; the send group and Codex\'s switches keep their width', () => {
  const narrow = atRule(CHROME, '@container tools (max-width: 440px)');
  assert.ok(narrow);
  assert.equal(value(rule(narrow, MODE), 'display'), 'none', 'the approval mode at 440px and below');
  assert.equal(value(rule(narrow, PLAN), 'display'), 'none', 'Plan at 440px and below');
  assert.ok(!rule(narrow, IDE) && !rule(narrow, `${PLAN}, ${IDE}`), 'not IDE context, which keeps its words where they fit');
  const wide = atRule(CHROME, '@container composer (min-width: 401px)');
  assert.equal(value(rule(wide, 'body.cx-chrome #tools .send-group'), 'flex'), 'none', 'the mode and the send button are not squeezed');
  assert.equal(value(rule(CHROME, 'body.cx-chrome #tools #planToggle, body.cx-chrome #tools #ideCtx'), 'flex'), 'none', 'the model\'s name gives way first');
});

test('codex-chrome.css: IDE context shows its icon alone in a row no wider than 325px, between Codex\'s 346 and 393 pages', () => {
  const r = atRule(CHROME, '@container tools (max-width: 325px)');
  assert.ok(r, 'a rule for a row no wider than 325px');
  assert.equal(value(rule(r, IDE), 'display'), 'none');
});

test('codex-chrome.js: fitted in the narrow box too, on the buttons\' line, the model\'s name and the selection cut short as on the other pages', () => {
  assert.doesNotMatch(OWN, /mark\(\[\]\);\n\s*if \(getComputedStyle\(row, '::before'\)\.content !== 'none'\) return;/, 'the narrow box is fitted');
  assert.match(OWN, /const lines = getComputedStyle\(row, '::before'\)\.content !== 'none' \? 2 : 1;/, 'two lines in the narrow box, one wider');
  assert.match(OWN, /return mids\.length <= lines && end <= edge/, 'a part on a line more does not fit');
  assert.match(OWN, /!e\.classList\.contains\('model-pill'\) && !e\.classList\.contains\('ctx-pill'\) && cutBy\(e\) > 0/, 'the model cut short still fits');
});
