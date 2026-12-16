// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A high contrast theme's ring round a focused message box with the auto mode line at its top (claude-permission-mode.css):
 * the Claude Code panel rings its box (its fieldset) 2px in the focus colour 1px inside its edge, and its notice line,
 * a box of its own over it, is not in the ring, the edge between them 2px of the focus colour. The line is inside
 * Agent Tower's box, so there the box's own ring (chat.css) gives way to one drawn round the part under the line: its
 * top on the line's bottom edge, placed by the line as its anchor, its sides and foot the box's, its corners the
 * box's at the foot and square at the top. The line's top and sides stay the contrast border. A box with no line keeps
 * chat.css's ring.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const css = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(ROOT, 'media', name), 'utf8');
const MODE = css.rulesOf(read('claude-permission-mode.css'));
const CHAT = css.rulesOf(read('chat.css'));

const HC = 'body.vscode-high-contrast';
const BOX_RING = `${HC} #composer:focus-within`;
const WITH_LINE = `${HC} #composer:has(> .cl-mode-line):focus-within`;
/* The ring under the line, drawn while the focus is in the box and not in the line itself. */
const UNDER = `${WITH_LINE}:not(:has(> .cl-mode-line:focus-within))::after`;

test("chat.css rings a focused box 2px in the mode's colour, 1px inside its edge, in a high contrast theme", () => {
  const r = css.of(CHAT, BOX_RING);
  assert.equal(r.outline, '2px solid var(--box-mode)');
  assert.equal(r['outline-offset'], '-1px');
});

test('with the auto mode line in the box, the box itself has no ring, and its rule wins over chat.css\'s', () => {
  assert.equal(css.of(MODE, WITH_LINE).outline, 'none');
  assert.ok(css.compare(css.specificity(WITH_LINE), css.specificity(BOX_RING)) > 0);
  assert.ok(at('claude-permission-mode.css') > at('chat.css'));
});

test("the ring goes round the part of the box under the line, its top on the line's bottom edge", () => {
  assert.equal(css.of(MODE, `${HC} #composer > .cl-mode-line`)['anchor-name'], '--cl-mode-line');
  const r = css.of(MODE, UNDER);
  assert.equal(r.content, '""');
  assert.equal(r.position, 'absolute');
  assert.equal(r.top, 'calc(anchor(--cl-mode-line bottom, 0px) - 1px)', "on the line's bottom edge, which is the box's edge under it");
  assert.deepEqual([r.left, r.right, r.bottom], ['-1px', '-1px', '-1px'], "the box's outer edges, inside which the box's ring is drawn");
  assert.equal(r.outline, '2px solid var(--box-mode)');
  assert.equal(r['outline-offset'], '-1px');
  assert.deepEqual([r['border-radius'], r['border-bottom-left-radius'], r['border-bottom-right-radius']], ['0', 'inherit', 'inherit'],
    "the box's corners at its foot, square under the line");
  assert.equal(css.of(CHAT, '#composer')['border-radius'], '12px');
  assert.equal(r['pointer-events'], 'none');
  /* The box places it, not the dock round it: a box with the line is positioned, the menus over it staying over it. */
  assert.equal(css.of(MODE, `${HC} #composer:has(> .cl-mode-line)`).position, 'relative');
  assert.equal(css.of(CHAT, '#composer').position, undefined, 'a box with no line is left as it was');
  for (const menu of ['#infoBox', '#subMenu', '#ctxBox']) assert.equal(css.of(CHAT, menu)['z-index'], '20', `${menu} over the box`);
});

test("the line's top and sides stay the contrast border, the edge under it the box's own", () => {
  const r = css.of(MODE, `${HC} .cl-mode-line`);
  assert.equal(r.margin, '-1px -1px 0');
  assert.match(r.border, /^1px solid /);
  assert.equal(r['border-bottom-color'], 'inherit');
});
