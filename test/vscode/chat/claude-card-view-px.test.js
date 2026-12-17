// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks that the view of a request card that the window steps work out (lib/claude-command-end.js viewFrom) is the
   view the page gives the card (chat/media/claude-command-cap.js viewFor), on a page laid out at level 0 and on one
   zoomed out to level -2, where a screen pixel is 1.44 page pixels: there the body can be a pixel higher than the
   page's inner height, and the 1px edge of the button to the latest message is drawn on one screen pixel. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const CAP = require(path.join(ROOT, 'chat', 'media', 'claude-command-cap.js'));
const { viewFrom } = require('./lib/claude-command-end');
const SP = require('./lib/screen-px');

/* A page with a log `log` high holding one row of the conversation, a bar under it whose blocks are `blocks` high, the
   button to the latest message 28px high inside an edge `edge` wide, the window `inner` high and the body `body`. */
function page({ log, inner, body, blocks, edge }) {
  const el = (style, extra = {}) => ({ style, classList: { contains: () => false }, ...extra });
  const shown = { display: 'block', position: 'static' };
  const nodes = {
    log: { clientHeight: log, children: [el(shown, { id: 'row-1' })] },
    bottom: { children: blocks.map((h) => el(shown, { clientHeight: h })) },
    toBottom: el({ height: '28px', boxSizing: 'border-box', borderTopWidth: `${edge}px`, borderBottomWidth: `${edge}px` }),
  };
  const win = { innerHeight: inner, getComputedStyle: (e) => e.style };
  return { defaultView: win, body: { offsetHeight: body }, getElementById: (id) => nodes[id] || null };
}

test('the steps work the card view out as the page does, at level 0 and zoomed out to level -2', () => {
  const zoomed = SP.edge(1, 1 / 0.6944443583488464);
  assert.ok(Math.abs(zoomed - 1.44) < 0.01, `a 1px edge is one screen pixel at level -2: ${zoomed}`);
  for (const [what, p, want] of [
    ['level 0', { log: 828, inner: 862, body: 862, blocks: [70, 36], edge: 1 }, 730],
    ['level -2, the body a pixel over the inner height', { log: 828, inner: 862, body: 863, blocks: [70, 36], edge: zoomed }, 731.88],
    ['level 0, the log short of the page', { log: 600, inner: 862, body: 862, blocks: [70, 36], edge: 1 }, 503],
  ]) {
    const set = CAP.viewFor(page(p));
    const steps = viewFrom({ log: p.log, page: p.inner, body: p.body, blocks: p.blocks.reduce((a, b) => a + b, 0), edge: p.edge });
    assert.ok(Math.abs(set - want) < 0.01, `${what}: the page gives ${set}, wanted ${want}`);
    assert.ok(Math.abs(steps - set) < 0.01, `${what}: the steps work out ${steps}, the page gives ${set}`);
  }
});

test('without the body or the edge the steps keep the view of a page at level 0', () => {
  assert.equal(viewFrom({ log: 828, page: 862, blocks: 106 }), 730);
});
