// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the focus ring of a high contrast theme on a Claude Code page whose message box shows the auto mode line
 * (media/claude-permission-mode.css), as Claude Code's panel draws its input under a notice: the ring goes round the
 * part of the box under the line only, 2px of the focus colour over the box's edge from the line's bottom edge down,
 * the line keeping its own edge; with the focus in the line itself the box has no ring and its edges at rest. The
 * ring of a box with no line stays the one chat.css draws round the whole box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LINE_CSS = fs.readFileSync(path.join(MEDIA, 'claude-permission-mode.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');

/* Each rule of `css` (no nested rules): selector text -> { property: value }, rules for the same selector merged. */
function rulesOf(css) {
  const out = new Map();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    const decl = out.get(sel) || {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim().replace(/\s+/g, ' ');
    }
    out.set(sel, decl);
  }
  return out;
}
const LINE = rulesOf(LINE_CSS);
const CHAT = rulesOf(CHAT_CSS);
const rule = (rules, sel) => rules.get(sel) || {};

/* The specificity of a simple selector list item of the kind these sheets use: [ids, classes, types]. A :has(), :not()
   or :is() counts as its argument. */
function specificity(sel) {
  let s = sel;
  let inner = [0, 0, 0];
  for (;;) {
    const m = s.match(/:(?:has|not|is)\(([^()]*)\)/);
    if (!m) break;
    const x = specificity(m[1].replace(/^>\s*/, ''));
    inner = inner.map((v, i) => v + x[i]);
    s = s.slice(0, m.index) + s.slice(m.index + m[0].length);
  }
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const classes = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length;
  const types = (s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+/g, ' ').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids + inner[0], classes + inner[1], types + inner[2]];
}
const outranks = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };

const WHOLE = 'body.vscode-high-contrast #composer:focus-within';
const NO_WHOLE = 'body.vscode-high-contrast #composer:has(> .cl-mode-line):focus-within';
const RING = 'body.vscode-high-contrast #composer:has(> .cl-mode-line):focus-within:not(:has(> .cl-mode-line:focus-within))::after';
const AT_REST = 'body.vscode-high-contrast #composer:has(> .cl-mode-line:focus-within)';

test('chat.css rings the whole message box 2px in the mode\'s colour in a high contrast theme, its edge 1px with corners of 12px', () => {
  const whole = rule(CHAT, WHOLE);
  assert.deepEqual([whole.outline, whole['outline-offset']], ['2px solid var(--box-mode)', '-1px']);
  const box = rule(CHAT, '#composer');
  assert.match(box.border, /^1px solid /, 'the box\'s edge is 1px, which the ring under the line steps out over');
  assert.equal(box['border-radius'], '12px');
});

test('with the auto mode line the whole box loses that ring, and a box laid over the part under the line takes it', () => {
  assert.equal(rule(LINE, NO_WHOLE).outline, 'none');
  assert.ok(outranks(specificity(NO_WHOLE), specificity(WHOLE)), `${NO_WHOLE} outranks ${WHOLE}`);
  const whole = rule(CHAT, WHOLE);
  const ring = rule(LINE, RING);
  assert.equal(ring.content, '""');
  assert.equal(ring.position, 'absolute');
  assert.equal(ring['pointer-events'], 'none', 'clicks go through it to the box');
  assert.deepEqual([ring.outline, ring['outline-offset']], [whole.outline, whole['outline-offset']], 'the very ring chat.css draws: 2px of the mode\'s colour, one inside the edge and one outside');
  assert.equal(rule(LINE, 'body.vscode-high-contrast #composer:has(> .cl-mode-line)').position, 'relative', 'the box is where the ring is placed from');
});

test('the ring\'s box runs from the line\'s bottom edge, the box\'s top edge there, to the box\'s outer edge, with its bottom corners', () => {
  assert.equal(rule(LINE, 'body.vscode-high-contrast #composer > .cl-mode-line')['anchor-name'], '--cl-mode-line');
  const ring = rule(LINE, RING);
  assert.equal(ring.top, 'anchor(--cl-mode-line bottom, 0px)', 'the line\'s bottom edge, where the box\'s top edge under it starts; the whole box where there is no anchor');
  assert.deepEqual([ring.right, ring.bottom, ring.left], ['0', '0', '0'], 'the box\'s outer edge: it draws no edge of its own while it has the line');
  assert.equal(ring['border-radius'], '0', 'square where it meets the line');
  assert.deepEqual([ring['border-bottom-right-radius'], ring['border-bottom-left-radius']], ['inherit', 'inherit'], 'the box\'s own corners at the bottom');
});

test('with the focus in the line itself the box has no ring and its edges at rest, as the panel leaves its input then', () => {
  assert.match(RING, /:not\(:has\(> \.cl-mode-line:focus-within\)\)::after$/);
  const rest = rule(LINE, AT_REST);
  const box = rule(CHAT, '#composer');
  assert.equal(rest['border-color'], 'var(--box-at-rest, var(--at-hairline-strong))');
  assert.ok(box.border.endsWith(rest['border-color']), 'the colour of the box\'s edge at rest in chat.css');
  assert.ok(outranks(specificity(AT_REST), specificity('#composer:focus-within')), `${AT_REST} outranks #composer:focus-within`);
});

test('the line\'s own box over the message box\'s edge is unchanged: its top and sides the contrast border', () => {
  const r = rule(LINE, 'body.vscode-high-contrast .cl-mode-line');
  assert.equal(r.margin, '-1px -1px 1px');
  assert.match(r.border, /^1px solid var\(--at-hairline-strong\b/);
  assert.equal(r['border-bottom'], 'none');
});

test('the line\'s style sheet comes after chat.css in the page', () => {
  const { STYLES } = require('../../src/ui/page-files.js');
  const at = (name) => STYLES.findIndex(([folder, file]) => folder === 'media' && file === name);
  const a = at('chat.css'), b = at('claude-permission-mode.css');
  assert.ok(a >= 0 && b > a, `claude-permission-mode.css (${b}) is loaded after chat.css (${a})`);
});
