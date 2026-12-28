// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line down a reply's steps, as the Claude Code panel's new look draws its rail: it leaves the 7px on either side
 * of each dot's middle, so that it runs between the dots without going through them and nothing of it shows inside a
 * hollow ring (a command running in the background, one that was stopped) or behind a dot that fades.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const CSS = chatText.style();

function rule(selector) {
  const at = CSS.indexOf(`\n${selector} {\n`);
  assert.ok(at >= 0, `a rule for ${selector}`);
  const start = CSS.indexOf('{', at) + 1;
  return CSS.slice(start, CSS.indexOf('}', start));
}
function value(body, prop) {
  const m = new RegExp(`(?:^|\\n)\\s*${prop}: ([^;]+);`).exec(body);
  assert.ok(m, `${prop} in ${body.trim()}`);
  return m[1].trim();
}
/* A length the rules write as a number of px or as calc(var(--dot-mid) ± N), where the dot's middle is `mid`. */
function length(v, mid) {
  if (v === '0') return 0;
  const px = /^(-?[\d.]+)px$/.exec(v);
  if (px) return Number(px[1]);
  const c = /^calc\(var\(--dot-mid\) ([+-]) ([\d.]+)px\)$/.exec(v);
  assert.ok(c, `a length from the dot's middle: ${v}`);
  return mid + (c[1] === '+' ? 1 : -1) * Number(c[2]);
}

const GAP = 7;
/* Each kind of step row: the rule that places its dot, the one that names its dot's middle for its line, and the rules
   that draw its line when it is the first of its run and the last. */
const KINDS = [
  { what: 'a call, a request, a question or a thinking row', row: 'body .tl::after', dot: 'body .tl::before',
    first: 'body .tl[data-steps="first"]::after', last: 'body .tl[data-steps="last"]::after' },
  { what: 'a remark before a call', row: 'body .msg.reply.tl.remark[data-steps]::after', dot: 'body .msg.reply.tl.remark::before',
    first: 'body .msg.reply.tl.remark[data-steps="first"]::after', last: 'body .tl[data-steps="last"]::after' },
  { what: 'the card of a step that could not be drawn', row: 'body .turn-broken.part-broken-step[data-steps]::after', dot: 'body .turn-broken.part-broken-step::before',
    first: 'body .turn-broken.part-broken-step[data-steps="first"]::after', last: 'body .turn-broken.part-broken-step[data-steps="last"]::after' },
];

test("each kind of step row names its dot's middle, 3.5px below the top of its 7px dot", () => {
  assert.match(rule('.tl::before'), /width: 7px;\n\s*height: 7px;/, 'the dot is 7px across');
  for (const k of KINDS) {
    const top = Number(/^([\d.]+)px$/.exec(value(rule(k.dot), 'top'))[1]);
    assert.equal(value(rule(k.row), '--dot-mid'), `${top + 3.5}px`, k.what);
  }
});

test("the line stops 7px short of each dot's middle, above it and below it, as the panel's rail does", () => {
  for (const k of KINDS) {
    const mid = Number(value(rule(k.row), '--dot-mid').replace('px', ''));
    const first = rule(k.first);
    assert.equal(length(value(first, 'top'), mid), mid + GAP, `${k.what}, first of its run: the line starts 7px below its dot's middle`);
    const last = rule(k.last);
    /* A kind's own rule for its last row may set only the height; the top is then the one every step's last row has. */
    const top = length(value(/\btop:/.test(last) ? last : rule('body .tl[data-steps="last"]::after'), 'top'), mid);
    assert.equal(top + length(value(last, 'height'), mid), mid - GAP, `${k.what}, last of its run: the line ends 7px above its dot's middle`);
  }
  const mid = rule('body .tl[data-steps="mid"]::after');
  assert.match(mid, /top: 0;\n\s*bottom: 0;/, 'a step between two others has the line from its top to its bottom');
  assert.match(mid, /background: linear-gradient\(var\(--step-rail, var\(--line\)\) calc\(var\(--dot-mid\) - 7px\), transparent 0 calc\(var\(--dot-mid\) \+ 7px\), var\(--step-rail, var\(--line\)\) 0\);/,
    "with nothing drawn from 7px above its dot's middle to 7px below it");
});

test('so a hollow ring has nothing inside it: the line leaves its middle clear, and the ring draws no fill of its own', () => {
  for (const sel of ['body #log .tool.tl.bg-runs::before', 'body #log .tool.tl.state-done.bg-stopped:not(.bg-runs)::before'])
    assert.match(rule(sel), /background: transparent;/, sel);
  /* The ring's 1.5px edge sits inside the 7px dot, and the 7px either side of the middle reach past both of its sides. */
  assert.ok(GAP > 7 / 2, "the gap is wider than the dot's half");
});
