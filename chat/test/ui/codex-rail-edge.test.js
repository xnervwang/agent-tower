// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The buttons of the rail beside the log (top, previous, the list's handle, next, bottom; chat-media.css #rail), as
 * the page's style sheets draw each side of them, worked out as the browser cascades a longhand from every shorthand
 * that sets it (border, border-right, border-color, border-radius ...) across every sheet the page loads.
 *   every page        the rail stands off the page's edge, at the scrollbar's left (codex-chrome.css on a Codex page,
 *                     claude-row-look.css on the others), so each button is closed on that side as on the other three:
 *                     the same 1px border in the same colour, its corners rounded on both sides, in a dark and a light
 *                     theme
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const pageFiles = require('../../src/ui/page-files');
const { rulesOf, el, cascade, matches, specOf, substitute, colours, topLevel } = require('./css-cascade');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const RULES = pageFiles.STYLES.filter((s) => s[0] === 'media')
  .flatMap(([, file]) => rulesOf(fs.readFileSync(path.join(MEDIA, file), 'utf8'), file))
  .map((r, order) => ({ ...r, order }));
const { computed } = cascade(RULES);

const more = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
/* The declaration among `names` (a longhand and the shorthands that set it) that wins on `e`, as the browser picks
   it: !important first, then the most specific selector, then the latest rule, and in one rule the latest of them. */
function winner(e, names) {
  let best = null;
  for (const r of RULES) {
    const hit = r.parsed.filter((s) => matches(e, s));
    if (!hit.length) continue;
    const spec = hit.map(specOf).reduce((m, s) => (more(s, m) ? s : m), [0, 0, 0]);
    r.decl.forEach((d, at) => {
      if (!names.includes(d.name)) return;
      const key = { important: d.important, spec, order: r.order + at / 1000 };
      if (!best || (key.important !== best.key.important ? key.important
        : more(key.spec, best.key.spec) || (!more(best.key.spec, key.spec) && key.order > best.key.order))) best = { d, key };
    });
  }
  return best && { name: best.d.name, value: substitute(best.d.value, (n) => computed(e, n)) };
}
const tokens = (v) => topLevel(v.trim(), ' ').map((t) => t.trim()).filter(Boolean);
const SIDES = ['top', 'right', 'bottom', 'left'];
/* The i-th of a 1-4 value box list (top, right, bottom, left). */
const boxPick = (list, i) => list[[[0, 0, 0, 0], [0, 1, 0, 1], [0, 1, 2, 1], [0, 1, 2, 3]][list.length - 1][i]];

/* e's border on `side`: its width in px (0 where its style is none) and its colour. */
function border(e, side) {
  const i = SIDES.indexOf(side);
  const of = (prop) => {
    const w = winner(e, ['border', `border-${side}`, `border-${prop}`, `border-${side}-${prop}`]);
    if (!w) return undefined;
    const t = tokens(w.value);
    if (w.name === `border-${prop}`) return boxPick(t, i);
    if (w.name === `border-${side}-${prop}`) return t[0];
    if (prop === 'width') return t.find((x) => /^[\d.]+px$/.test(x)) || (t.includes('none') ? '0px' : undefined);
    if (prop === 'style') return t.find((x) => /^(none|solid|dashed|dotted|double)$/.test(x));
    return t.find((x) => colours(x) !== x || /^(rgba?|#)/.test(x));
  };
  const style = of('style');
  return { width: style === 'none' ? 0 : parseFloat(of('width') || '0'), style, colour: colours(of('color') || '') };
}
/* e's radius at one corner, in px. */
function radius(e, corner) {
  const i = ['top-left', 'top-right', 'bottom-right', 'bottom-left'].indexOf(corner);
  const w = winner(e, ['border-radius', `border-${corner}-radius`]);
  if (!w) return 0;
  return parseFloat(w.name === 'border-radius' ? boxPick(tokens(w.value.split('/')[0]), i) : tokens(w.value)[0]);
}

const BUTTONS = ['railTop', 'railPrev', 'navBtn', 'railNext', 'railBottom'];
/* A page of `look` ('codex' or 'panel') in a `theme` theme, with the rail and its buttons as chat-panel.js writes
   them (in #middle, the log's parent). */
function page(look, theme = 'vscode-dark') {
  const buttons = BUTTONS.map((id) => el('button', { id, classes: ['rail-btn'] }));
  el('body', { classes: look === 'codex' ? ['cx-tl', theme] : [theme], attrs: { 'data-look': look, 'data-agent': look === 'codex' ? 'Codex' : 'Claude Code' } },
    [el('div', { id: 'middle' }, [el('main', { id: 'log' }), el('div', { id: 'rail' }, buttons)])]);
  return buttons;
}

for (const theme of ['vscode-dark', 'vscode-light']) {
  test(`on a Codex page each of the rail's buttons is closed on its right side as on its left, in a ${theme.slice(7)} theme`, () => {
    for (const b of page('codex', theme)) {
      const left = border(b, 'left');
      const right = border(b, 'right');
      assert.equal(left.width, 1, `${b.id} has the 1px widget border on its left`);
      assert.deepEqual(right, left, `${b.id}: its right border as its left, so that it does not end in the open beside the scrollbar`);
      for (const side of ['top', 'bottom']) assert.deepEqual(border(b, side), left, `${b.id}: the same border at its ${side}`);
      const r = radius(b, 'top-left');
      assert.ok(r > 0, `${b.id} keeps its rounded left corners`);
      for (const corner of ['top-right', 'bottom-right', 'bottom-left']) assert.equal(radius(b, corner), r, `${b.id}: its ${corner} corner rounded as its top-left`);
    }
  });
}

for (const theme of ['vscode-dark', 'vscode-light']) {
  test(`on a Claude Code page each of the rail's buttons is closed on its right side as on its left, in a ${theme.slice(7)} theme`, () => {
    for (const b of page('panel', theme)) {
      const left = border(b, 'left');
      const right = border(b, 'right');
      assert.equal(left.width, 1, `${b.id} has the 1px widget border on its left`);
      assert.deepEqual(right, left, `${b.id}: its right border as its left, so that it does not end in the open beside the scrollbar`);
      const r = radius(b, 'top-left');
      assert.ok(r > 0, `${b.id} keeps its rounded left corners`);
      for (const corner of ['top-right', 'bottom-right', 'bottom-left']) assert.equal(radius(b, corner), r, `${b.id}: its ${corner} corner rounded as its top-left`);
    }
  });
}
