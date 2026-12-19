// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How lib/cx-compare.js picture() decides that a page is at rest: two pictures of the editor area taken one after the
 * other are the same once the boxes of what keeps moving in the page are left out (MOVING finds them, areaOf leaves
 * them out), and nothing else is left out, so that a change anywhere else, the rest of a running row included, still
 * counts. When they are not the same, differ gives the box where they differ, which the step's log names.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { areaOf, differ, MOVING } = require('./lib/cx-compare');

/* A decoded picture, every pixel grey but the pixels `set` ([x, y]), which are red. */
function picture(w, h, set = []) {
  const data = Buffer.alloc(w * h * 4, 0x40);
  for (const [x, y] of set) data.writeUInt32BE(0xff0000ff, (y * w + x) * 4);
  return { width: w, height: h, data };
}

test('a difference between two pictures counts only outside the boxes left out', () => {
  const box = { x: 0, y: 0, width: 20, height: 10 };
  const hole = { x: 14, y: 2, width: 4, height: 4 };
  const a = picture(20, 10), inHole = picture(20, 10, [[15, 3], [17, 5]]), outside = picture(20, 10, [[15, 3], [2, 8]]);
  assert.ok(areaOf(a, box, [hole]).equals(areaOf(inHole, box, [hole])), 'a change inside the box left out does not count');
  assert.ok(!areaOf(a, box).equals(areaOf(inHole, box)), 'with nothing left out it does');
  assert.ok(!areaOf(a, box, [hole]).equals(areaOf(outside, box, [hole])), 'a change elsewhere in the picture still counts');
  assert.equal(inHole.data.readUInt32BE((3 * 20 + 15) * 4), 0xff0000ff, 'the picture itself is left as it was');
});

test('differ() gives the smallest box around the pixels that differ, ignoring those inside a box left out', () => {
  const box = { x: 0, y: 0, width: 20, height: 10 };
  const a = picture(20, 10), b = picture(20, 10, [[3, 4], [6, 7], [15, 3]]);
  assert.equal(differ(a, a, box), null);
  assert.deepEqual(differ(a, b, box), { x: 3, y: 3, width: 13, height: 5 });
  assert.deepEqual(differ(a, b, box, [{ x: 14, y: 2, width: 4, height: 4 }]), { x: 3, y: 4, width: 4, height: 4 });
});

test('MOVING() finds the elements on screen running an endless animation and skips animations that end, are paused or are not shown', () => {
  const el = (tag, cls, rect, shown = true, position = 'static') => ({ tagName: tag.toUpperCase(), className: cls, clientLeft: 1, clientTop: 1, position,
    getClientRects: () => (shown ? [rect] : []), getBoundingClientRect: () => rect });
  const anim = (target, name, endTime, playState = 'running', pseudoElement = null) => ({ animationName: name, playState, effect: { target, pseudoElement, getComputedTiming: () => ({ endTime }) } });
  const spinner = el('svg', { baseVal: 'animate-spin size-4' }, { left: 1340, top: 70, width: 20, height: 20 });
  const fading = el('div', 'row fade-in', { left: 0, top: 0, width: 900, height: 40 });
  const paused = el('span', 'dots', { left: 10, top: 10, width: 6, height: 6 });
  const hidden = el('i', 'shimmer', { left: 0, top: 0, width: 0, height: 0 }, false);
  const row = el('div', 'tool tl state-running', { left: 300, top: 480, width: 1016, height: 44 }, true, 'relative');
  const shimmer = el('span', 'loading-shimmer', { left: 30, top: 600, width: 120, height: 18 });
  const styles = new Map([[row, { '::before': { position: 'absolute', left: '9px', top: '19px', width: '7px', height: '7px' } }]]);
  global.getComputedStyle = (e, pseudo) => (pseudo ? (styles.get(e) || {})[pseudo] || { position: 'static', left: 'auto', top: 'auto', width: 'auto', height: 'auto' } : { position: e.position });
  global.document = {
    getAnimations: () => [anim(spinner, 'spin', Infinity), anim(fading, 'fade', 300), anim(paused, 'dots', Infinity, 'paused'),
      anim(hidden, 'shimmer', Infinity), anim(spinner, 'pulse', Infinity), anim(row, 'pulse', Infinity, 'running', '::before'), anim(shimmer, 'shimmer', Infinity)],
  };
  let found;
  try { found = MOVING(); } finally { delete global.document; delete global.getComputedStyle; }
  assert.deepEqual(found, [
    { x: 1340, y: 70, width: 20, height: 20, what: 'spin on svg.animate-spin.size-4' },
    { x: 310, y: 500, width: 7, height: 7, what: 'pulse::before on div.tool.tl.state-running' },
    { x: 30, y: 600, width: 120, height: 18, what: 'shimmer on span.loading-shimmer' },
  ], "the spinner once for its two animations, the running row's pulsing dot by the dot's own box, and the shimmer");
});
