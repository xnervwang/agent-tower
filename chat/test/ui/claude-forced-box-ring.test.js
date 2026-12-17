// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box for other words on a request card and Other's box on a question card while they hold the focus, with the
 * system's colours forced, on a Claude Code or OpenCode page (media/claude-look.css): ringed 2px in the selection
 * colour over the page's other rings, as the Claude Code panel's new look rings them then, the ring's offset left as
 * the box's own focus rule sets it. A Codex page keeps its own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');

const LOOK = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-look.css'), 'utf8');
const PG = 'body:not([data-agent="Codex"])';
const DENY = `${PG} .permission:not(.settled) .perm-deny-row:focus-within`;
const OTHER = `${PG} .question.cc-ask.cc-tabs:not(.settled) .q-other-row .q-other:focus`;
const FORCED = '@media (forced-colors: active)';

/* The rules of every block of the sheet whose prelude is `prelude`, as rulesOf gives them. */
function blocks(css, prelude) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  for (let start = text.indexOf(`${prelude} {`); start >= 0; start = text.indexOf(`${prelude} {`, start + 1)) {
    const open = text.indexOf('{', start);
    let depth = 1, j = open + 1;
    while (j < text.length && depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
    out.push(...rulesOf(text.slice(open + 1, j - 1)));
  }
  return out;
}

test('with the colours forced, both boxes holding the focus are ringed 2px in the selection colour, over any other ring', () => {
  const forced = blocks(LOOK, FORCED);
  assert.deepEqual(of(forced, DENY), { outline: '2px solid Highlight !important' }, DENY);
  /* Other's box is the field itself, whose edge with the focus the browser draws in the selection colour: kept in the
     text's colour, as the panel's box round its field. */
  assert.deepEqual(of(forced, OTHER), { outline: '2px solid Highlight !important', 'border-color': 'CanvasText !important' }, OTHER);
});

test('the ring keeps the offset of the box\'s own focus rule, which the forced rule names the same element as', () => {
  const top = rulesOf(LOOK);
  for (const sel of [DENY, OTHER]) {
    const own = of(top, sel);
    assert.equal(own['outline-offset'], '-1px', `${sel} sets its offset`);
    assert.ok(own.outline, `${sel} rings the box in the page's accent`);
    assert.ok(!('outline-offset' in of(blocks(LOOK, FORCED), sel)), 'the forced rule leaves it');
  }
});

test('the rules are for a Claude Code or OpenCode page only, but the request card\'s fold button\'s, which is every page\'s', () => {
  for (const r of blocks(LOOK, FORCED)) {
    assert.ok(r.selector.startsWith('body') && (r.selector.includes(':not([data-agent="Codex"])')
      || r.selector === 'body[data-agent] .permission:not(.settled) .perm-fold::before'), r.selector);
  }
});
