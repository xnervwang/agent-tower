// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A message box wider than the narrow one (400px) whose row of buttons has no room on one line even squeezed, as with a
 * long mode and the selection's pill in a box about 430px wide: on a Claude Code or OpenCode page it takes the narrow
 * box's lines, the model's name over the buttons, as the Claude Code panel's new look does at its footer's fit stage 2.
 * composer-fit.js reads the row from stage 0 with the mark off and marks the box (#composer data-fit="lines"); chat.css
 * then sets --fit-lines, which both sets of the narrow box's rules ask for besides the width. A Codex page is never
 * marked and keeps Codex's footer. How the stages are picked is in composer-fit-wide.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const SCRIPT = read('media', 'composer-fit.js');
const HEAD = '@container composer (max-width: 400px) or style(--fit-lines: 1) {';

test('a marked box on a Claude Code or OpenCode page sets --fit-lines, a Codex page never', () => {
  const rules = css.rulesOf(CSS);
  assert.equal(css.of(rules, 'body:not([data-agent="Codex"]) #composer[data-fit="lines"]')['--fit-lines'], '1');
  assert.deepEqual(rules.filter((r) => r.selector.includes('[data-fit') || '--fit-lines' in r.decl).map((r) => r.selector),
    ['body:not([data-agent="Codex"]) #composer[data-fit="lines"]'], 'no other rule sets it, none for a Codex page');
});

test("both sets of the narrow box's rules take a marked box as well as one 400px wide or less", () => {
  const heads = [...CSS.matchAll(/^@container composer [^{]*\{$/gm)].map((m) => m[0]);
  assert.deepEqual(heads, [HEAD, HEAD], 'the lines, then the steps composer-fit.js takes');
  const lines = CSS.slice(CSS.indexOf(HEAD));
  assert.match(lines, /^@container composer \(max-width: 400px\) or style\(--fit-lines: 1\) \{\n\s*body\[data-agent\] #tools \{\n\s*flex-wrap: wrap;/);
});

test('composer-fit.js marks a wide box whose row does not fit even squeezed, read with the mark off, and never a Codex page', () => {
  assert.match(SCRIPT, /const squeezes = document\.body\.dataset\.agent !== 'Codex';/);
  assert.match(SCRIPT, /function fit\(\) \{\n\s*queued = false;\n\s*stageAt\(0, \[\]\);\n\s*if \(composer\.dataset\.fit !== undefined\) delete composer\.dataset\.fit;\n\s*if \(narrow\(\)\) \{ set\(F\.lower\(look\)\); return; \}\n\s*set\(\[\]\);\n\s*if \(!squeezes\) return;/,
    'the mark taken off first, so the row is read on one line; a box narrow by its width needs none');
  assert.match(SCRIPT, /if \(got\.stage === 2\) \{\n\s*composer\.dataset\.fit = 'lines';\n\s*set\(F\.lower\(look\)\);/);
  /* The row fits by its parts' real right edge: a send button 0.14px past the box's edge is past it. */
  assert.match(SCRIPT, /end = Math\.max\(end, e\.getBoundingClientRect\(\)\.right \+ px\(c\.marginRight\)\);\n\s*\}\n\s*return end <= edge \+ 1 \/ 64;/);
  assert.match(SCRIPT, /const edge = tools\.getBoundingClientRect\(\)\.right - px\(s\.borderRightWidth\) - px\(s\.paddingRight\);/);
  assert.doesNotMatch(SCRIPT, /scrollWidth > tools\.clientWidth \+ 1/, 'no whole pixel of slack');
  /* The mark is on #composer, outside the row it watches, so setting it fits nothing again. */
  assert.match(SCRIPT, /new MutationObserver\(later\)\.observe\(tools, \{ subtree: true,/);
  assert.match(SCRIPT, /if \(composer\.clientWidth !== width\) \{ width = composer\.clientWidth; later\(\); \}/, 'and only a change of the box\'s width, not of its height, fits it again');
});
