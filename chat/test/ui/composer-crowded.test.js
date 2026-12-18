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
  assert.match(SCRIPT, /function fit\(\) \{\n\s*queued = false;\n\s*stageAt\(0, \[\]\);\n\s*if \(composer\.dataset\.fit !== undefined\) delete composer\.dataset\.fit;\n\s*if \(narrow\(\)\) \{ held = null; set\(F\.lower\(look\)\); return; \}\n\s*set\(\[\]\);\n\s*if \(!squeezes\) return;/,
    'the mark taken off first, so the row is read on one line; a box narrow by its width needs none');
  assert.match(SCRIPT, /if \(got\.stage === 2\) \{\n\s*composer\.dataset\.fit = 'lines';\n\s*set\(F\.lower\(look\)\);/);
  /* The row fits by its parts' real right edge: a send button 0.14px past the box's edge is past it, at a device pixel
     a CSS pixel or smaller; one flush with a padding laid out in 64ths of a device pixel, in a window zoomed out as on
     a macOS runner, is not (0.005px past a 5px padding read as set). */
  assert.match(SCRIPT, /end = Math\.max\(end, e\.getBoundingClientRect\(\)\.right \+ px\(c\.marginRight\)\);\n\s*\}\n\s*return end <= edge \+ GRAIN \/ \(window\.devicePixelRatio \|\| 1\);/);
  const grain = Number(/const GRAIN = ([\d.]+) \/ (\d+);/.exec(SCRIPT).slice(1).reduce((a, b) => a / b));
  for (const dpr of [1, 2]) assert.ok(0.14 > grain / dpr, `0.14px past the edge is past it at a device pixel ratio of ${dpr}`);
  assert.ok(0.005 <= grain / (1 / 1.44), 'a part flush with the padding at two zoom levels down fits');
  assert.ok(grain / (1 / 1.44) < 0.14, 'and 0.14px past it there still does not');
  assert.match(SCRIPT, /const edge = tools\.getBoundingClientRect\(\)\.right - px\(s\.borderRightWidth\) - px\(s\.paddingRight\);/);
  assert.doesNotMatch(SCRIPT, /scrollWidth > tools\.clientWidth \+ 1/, 'no whole pixel of slack');
  /* The mark is on #composer, outside the row it watches, so setting it fits nothing again; the row is fitted as soon as
     its parts change, before the frame is drawn, and what the fitting changes in the row starts no fitting of its own. */
  assert.match(SCRIPT, /const parts = new MutationObserver\(\(\) => \{\n\s*watchParts\(\);\n\s*F\.fits = \(F\.fits \|\| 0\) \+ 1;\n\s*fitRow\(\);\n\s*parts\.takeRecords\(\);\n\s*\}\);\n\s*parts\.observe\(tools, \{ subtree: true,/);
  assert.match(SCRIPT, /if \(composer\.clientWidth !== width\) \{ width = composer\.clientWidth; later\(\); \}/, 'and only a change of the box\'s width, not of its height, fits it again');
});
