// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line across the log where the model switched between turns, as the Claude Code panel's new look draws it, and
 * the date line, which keeps its own look (media/switch-line.css, media/chat.css, media/chat.js):
 *   the switch line   "Switched to <model>" between two wavy lines 7px high: the words in the quiet ink at 12/13 of
 *                     the chat's size on one line with an ellipsis, the waves in the quiet ink at half its alpha (a
 *                     high contrast theme's contrast border, forced colours' text colour), 8px over and under the
 *                     words, 10px to each wave, 15px under it; no pointer, no tooltip, and none of the model menu's
 *                     switch rows' rules, whose class it no longer has; shown whether or not the times are
 *   the date line     the date between two straight lines 1px high in the hairline colour, as before
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const read = (name) => fs.readFileSync(path.join(MEDIA, name), 'utf8');
const PAGE = chatText.script();
const CSS = chatText.style();
const LINE = read('switch-line.css');
const SHEETS = fs.readdirSync(MEDIA).filter((n) => n.endsWith('.css')).map((n) => [n, read(n)]);

/* The declarations of the rule for exactly `sel` in `css` that starts a line, or null. */
function rule(css, sel) {
  const m = new RegExp(`(?:^|\\n)\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(css);
  return m ? m[1] : null;
}
/* The value `prop` has in the rule for `sel`, or null. */
function value(css, sel, prop) {
  const body = rule(css, sel);
  const m = body && new RegExp(`(?:^|\\n)\\s*${prop}: ([^;]+);`).exec(body);
  return m ? m[1].trim() : null;
}
/* Every rule of `css` as [selector list, declarations], comments left out. */
function rules(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let m;
  while ((m = re.exec(text))) out.push([m[1].trim(), m[2]]);
  return out;
}
/* The switch line's branch of createOther and of fillOther in chat.js. */
const made = /if \(style === 'switch'\) \{\n([\s\S]*?)\n {4}\}/.exec(PAGE);
const filled = /if \(entry\.line === 'switch'\) \{\n([\s\S]*?)\n {4}\}/.exec(PAGE);

test('the switch line is made of classes of its own, not the date line\'s or the model menu\'s switch rows\'', () => {
  assert.ok(made, 'createOther draws a switch');
  assert.match(made[1], /entry\.el = el\('div', 'switch-line'\);/);
  assert.match(made[1], /entry\.lineLabel = el\('span', 'switch-label'\);/);
  assert.match(made[1], /entry\.el\.append\(el\('span', 'switch-wave'\), entry\.lineLabel, el\('span', 'switch-wave'\)\);/);
  assert.doesNotMatch(made[1], /day-|model-switch/, 'none of the date line\'s classes, nor the menu row\'s model-switch');
  assert.ok(filled, 'fillOther fills a switch');
  assert.doesNotMatch(filled[1], /\.el\.title\s*=|\.title = |setAttribute\('title'/, 'no tooltip on the line');
  assert.match(filled[1], /put\(entry\.lineFull \|\| entry\.lineLabel, `Switched to /, 'into the full words where the line\'s words are a button');
});

test('the date line keeps its classes and its straight lines', () => {
  assert.match(PAGE, /e\.day = el\('div', 'day-line'\);\n\s*e\.dayLabel = el\('span', 'day-label'\);\n\s*e\.day\.append\(el\('span', 'day-wave'\), e\.dayLabel, el\('span', 'day-wave'\)\);/);
  assert.equal(value(CSS, 'body .day-wave', 'height'), '1px');
  assert.equal(value(CSS, 'body .day-wave', 'mask'), 'none');
  assert.equal(value(CSS, 'body .day-wave', 'background-color'), 'var(--at-hairline)');
  assert.equal(value(CSS, '.day-label', 'font-size'), '0.9em');
});

test('the switch line is drawn as the panel\'s new look draws its line', () => {
  assert.equal(value(LINE, '.switch-line', 'display'), 'flex');
  assert.equal(value(LINE, '.switch-line', 'align-items'), 'center');
  assert.equal(value(LINE, '.switch-line', 'gap'), '10px', '10px from the words to each wave');
  assert.equal(value(LINE, '.switch-line', 'padding'), '8px 0', '8px over and under the words');
  assert.equal(value(LINE, '.switch-line', 'margin'), '0 0 15px');
  assert.equal(value(LINE, '.switch-line:has(+ .switch-line)', 'margin-bottom'), '4px', '4px over another switch line right under it');
  assert.match(CSS, /\nbody \.msg\.user,\nbody \.msg\.user\[data-next="reply"\],\nbody \.msg\.user\[data-next="row"\] \{\n\s*margin: 16px 0 8px;\n\}/,
    'which with the 16px over the next message of yours is the panel\'s 31px from its line to that message\'s box');
  assert.equal(value(LINE, '.switch-line', 'color'), 'var(--at-ink-quiet)', 'the quiet ink');
  assert.equal(value(LINE, '.switch-label', 'font-size'), 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)', '12/13 of the chat\'s size');
  assert.equal(value(LINE, '.switch-label', 'white-space'), 'nowrap');
  assert.equal(value(LINE, '.switch-label', 'overflow'), 'hidden');
  assert.equal(value(LINE, '.switch-label', 'text-overflow'), 'ellipsis');
  assert.equal(value(LINE, '.switch-label', 'min-width'), '0');
  assert.equal(value(LINE, '.switch-label', 'line-height'), null, 'the log\'s 1.5, as the panel\'s words take theirs');
  assert.equal(value(LINE, '.switch-wave', 'flex'), '1');
  assert.equal(value(LINE, '.switch-wave', 'min-width'), '32px');
  assert.equal(value(LINE, '.switch-wave', 'height'), '7px');
  assert.equal(value(LINE, '.switch-wave', 'background-color'), 'color-mix(in srgb, var(--at-ink-quiet) 50%, transparent)', 'the quiet ink at half its alpha');
  assert.match(value(LINE, '.switch-wave', 'mask-image'), /^url\("data:image\/svg\+xml,%3Csvg width='14' height='7' viewBox='0 0 14 7'.*%3Cpath d='M0 3\.5 Q 3\.5 0, 7 3\.5 T 14 3\.5' fill='none' stroke='black' stroke-width='1'\/%3E/,
    'a wave 14px long and 7px high');
  assert.equal(value(LINE, '.switch-wave', 'mask-repeat'), 'round no-repeat', 'whole waves across the line');
  assert.equal(value(LINE, '.switch-wave', 'mask-position'), 'left center');
  assert.equal(value(LINE, 'body.vscode-high-contrast .switch-wave', 'background-color'), 'var(--at-hairline-strong)', 'a high contrast theme\'s contrast border');
  assert.match(LINE, /@media \(forced-colors: active\) \{\n\s*\.switch-wave \{\n\s*forced-color-adjust: none;\n\s*background-color: CanvasText;\n\s*\}\n\}/);
  assert.match(CSS, /body\.vscode-high-contrast \{[^}]*--at-hairline-strong: var\(--vscode-contrastBorder\);/);
  assert.match(CSS, /body\.vscode-high-contrast \{[^}]*--at-ink-quiet: var\(--vscode-descriptionForeground\);/);
});

test('no rule gives the switch line a pointer, a fill under it or a menu row\'s spacing, and the times being off leave it shown', () => {
  for (const [name, css] of SHEETS) {
    for (const [sel, body] of rules(css)) {
      if (!/\.switch-(line|label|wave)\b/.test(sel)) continue;
      assert.equal(name, 'switch-line.css', `only switch-line.css styles the switch line (${name}: ${sel})`);
      /* On Claude Code and OpenCode pages the words are a button that opens them (claude-switch-open.test.js checks
         it), and under the pointer they light to the chat's ink, as in the panel's new look. */
      if (sel === 'body[data-look="panel"] .switch-label.openable' || sel === 'body[data-look="panel"] .switch-label.openable:hover') continue;
      assert.doesNotMatch(body, /\bcursor\s*:/, `${sel} sets no pointer`);
      assert.doesNotMatch(sel, /:hover|:focus/, `${sel} changes nothing under the pointer or the keys`);
    }
  }
  assert.doesNotMatch(CSS, /data-off~="timestamps"\][^{]*\.switch-line/);
});

test('switch-line.css loads after chat.css, whose inks it uses', () => {
  assert.ok(at('switch-line.css') > at('chat.css'), 'after chat.css');
  assert.ok(at('switch-line.css') > -1);
});
