// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks that the window step claude-command-view (lib/claude-command-view.js) reads a command card's page as the page
   works out the card's view (chat/media/claude-command-cap.js viewFor), on a page laid out at level 0 and on one zoomed
   out to level -2, where a screen pixel is 1.44 page pixels: there the 1px edge of the button to the latest message is
   drawn on one screen pixel, and the body can be a pixel higher than the page's inner height. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const CAP = require(path.join(ROOT, 'chat', 'media', 'claude-command-cap.js'));
const { readView, panelView } = require('./lib/claude-command-view');
const SP = require('./lib/screen-px');

/* devicePixelRatio of a window at zoom level -2 on a screen of one device pixel per page pixel. */
const ZOOMED = 0.6944443583488464;

/*
 * A page with an open command card over the message box: the window `inner` high and the body `body`, the log `log`
 * high holding one row of the conversation and the card, the bar under it with blocks `blocks` high, the button to
 * the latest message 28px high inside an edge as a window of devicePixelRatio `dpr` draws a 1px one. The card's view
 * is the one the page gives it.
 */
function page({ inner, body, log, blocks, dpr }) {
  const edge = SP.edge(1, 1 / dpr);
  const styles = new Map();
  const rect = (height = 0) => ({ top: 0, bottom: height, left: 0, right: 334, width: 334, height });
  const kids = blocks.map((h, i) => { const e = { id: i ? '' : 'dock', className: '', clientHeight: h, getBoundingClientRect: () => rect(h) }; styles.set(e, { display: 'block', position: 'static' }); return e; });
  const card = {
    className: 'permission', classList: { contains: (c) => c === 'permission' }, dataset: {}, getAttribute: () => null,
    style: { props: {}, getPropertyValue(k) { return this.props[k] || ''; } },
  };
  const box = {
    getClientRects: () => [rect(120)], closest: () => card, getBoundingClientRect: () => rect(120),
    hasAttribute: (k) => k === 'data-full', scrollHeight: 900, clientHeight: 120, textContent: 'echo abcdefghij',
  };
  styles.set(box, { maxHeight: '280px' });
  const bodyNode = { offsetHeight: body, classList: { contains: (c) => c === 'vscode-dark' } };
  styles.set(bodyNode, { getPropertyValue: (k) => (k === '--vscode-chat-font-size' ? '13px' : '') });
  const jump = { hidden: true, clientHeight: 0 };
  styles.set(jump, { height: '28px', boxSizing: 'border-box', borderTopWidth: `${edge}px`, borderBottomWidth: `${edge}px` });
  const row = { id: 'row-1', classList: { contains: () => false }, dataset: {} };
  const ids = { log: { clientHeight: log, children: [row, card] }, bottom: { children: kids }, toBottom: jump };
  const getComputedStyle = (e) => styles.get(e) || { display: 'block', position: 'static' };
  const doc = {
    body: bodyNode, defaultView: { innerHeight: inner, getComputedStyle },
    getElementById: (id) => ids[id] || null,
    querySelector: (sel) => (sel === '.permission:not(.settled) .perm-what.mono' ? box : null),
  };
  card.style.props['--view'] = `${CAP.viewFor(doc, card)}px`;
  return { doc, card, getComputedStyle, inner, dpr };
}

/* Runs the step's in-page reader on page `p`, as the step's frame would. */
function onPage(p) {
  const keys = ['document', 'getComputedStyle', 'innerHeight', 'innerWidth', 'devicePixelRatio'];
  const was = keys.map((k) => Object.getOwnPropertyDescriptor(globalThis, k));
  Object.assign(globalThis, { document: p.doc, getComputedStyle: p.getComputedStyle, innerHeight: p.inner, innerWidth: 346, devicePixelRatio: p.dpr });
  try { return readView(); } finally {
    keys.forEach((k, i) => { if (was[i]) Object.defineProperty(globalThis, k, was[i]); else delete globalThis[k]; });
  }
}

test('the step works the card view out as the page does, at level 0 and zoomed out to level -2', () => {
  for (const [what, p, want] of [
    ['level 0', { inner: 832, body: 832, log: 797, blocks: [106], dpr: 1 }, 700],
    ['level -2', { inner: 832, body: 832, log: 797, blocks: [106], dpr: ZOOMED }, 700.88],
    ['level -2, a page about three quarters as high', { inner: 609, body: 609, log: 574, blocks: [106], dpr: ZOOMED }, 477.88],
    ['level -2, the body a pixel over the inner height', { inner: 862, body: 863, log: 828, blocks: [70, 36], dpr: ZOOMED }, 731.88],
    ['level 0, the log short of the page', { inner: 862, body: 862, log: 600, blocks: [70, 36], dpr: 1 }, 503],
  ]) {
    const pg = page(p);
    const set = parseFloat(pg.card.style.getPropertyValue('--view'));
    assert.ok(Math.abs(set - want) < 0.01, `${what}: the page gives ${set}, wanted ${want}`);
    const x = onPage(pg);
    assert.equal(x.viewSet, set, `${what}: the step reads the view the card has`);
    assert.equal(x.body, p.body, `${what}: the step reads the body's height`);
    assert.ok(Math.abs(x.edge - (p.dpr < 1 ? 1 / p.dpr : 1)) < 1e-9, `${what}: a 1px edge is ${x.edge}px as drawn`);
    assert.ok(Math.abs(panelView(x) - set) < 0.01, `${what}: the step works out ${panelView(x)}, the page gives ${set}`);
  }
});

test('a read without the body or the edge keeps the view of a page at level 0', () => {
  assert.equal(panelView({ log: 797, page: 832, under: 106 }), 700);
  assert.equal(panelView({ log: 500, page: 832, under: 106 }), 403);
});
