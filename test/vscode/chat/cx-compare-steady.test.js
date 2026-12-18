// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How lib/cx-compare.js picture() tells a page at rest: two pictures of the editor area in a row the same, the boxes of
 * what keeps moving in the page left out (MOVING marks them, areaOf leaves them out) and nothing else; and where two
 * pictures differ when they are not the same (differ), which the step's log names.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { areaOf, differ, MOVING } = require('./lib/cx-compare');

/* A decoded picture `w` by `h`, every pixel grey, with the pixels `set` ([x, y]) red. */
function picture(w, h, set = []) {
  const data = Buffer.alloc(w * h * 4, 0x40);
  for (const [x, y] of set) data.writeUInt32BE(0xff0000ff, (y * w + x) * 4);
  return { width: w, height: h, data };
}

test('two pictures that differ only inside a box left out are the same; outside it, or with nothing left out, they are not', () => {
  const box = { x: 0, y: 0, width: 20, height: 10 };
  const hole = { x: 14, y: 2, width: 4, height: 4 };
  const a = picture(20, 10), inHole = picture(20, 10, [[15, 3], [17, 5]]), outside = picture(20, 10, [[15, 3], [2, 8]]);
  assert.ok(areaOf(a, box, [hole]).equals(areaOf(inHole, box, [hole])), 'a change inside the box left out does not count');
  assert.ok(!areaOf(a, box).equals(areaOf(inHole, box)), 'with nothing left out it does');
  assert.ok(!areaOf(a, box, [hole]).equals(areaOf(outside, box, [hole])), 'a change outside the box left out still counts');
  assert.equal(inHole.data.readUInt32BE((3 * 20 + 15) * 4), 0xff0000ff, 'the picture itself is left as it was');
});

test('where two pictures differ: the box round the pixels that differ, those inside a box left out not counted', () => {
  const box = { x: 0, y: 0, width: 20, height: 10 };
  const a = picture(20, 10), b = picture(20, 10, [[3, 4], [6, 7], [15, 3]]);
  assert.equal(differ(a, a, box), null);
  assert.deepEqual(differ(a, b, box), { x: 3, y: 3, width: 13, height: 5 });
  assert.deepEqual(differ(a, b, box, [{ x: 14, y: 2, width: 4, height: 4 }]), { x: 3, y: 4, width: 4, height: 4 });
});

test('what keeps moving: an element on screen running an animation with no end, not one that ends, is paused or is not shown', () => {
  const made = [];
  const el = (tag, cls, shown = true) => {
    const e = { tagName: tag.toUpperCase(), className: cls, attrs: {}, getClientRects: () => (shown ? [{}] : []),
      setAttribute(k, v) { this.attrs[k] = String(v); }, hasAttribute(k) { return k in this.attrs; }, removeAttribute(k) { delete this.attrs[k]; } };
    made.push(e);
    return e;
  };
  const anim = (target, name, endTime, playState = 'running') => ({ animationName: name, playState, effect: { target, getComputedTiming: () => ({ endTime }) } });
  const spinner = el('svg', { baseVal: 'animate-spin size-4' });
  const fading = el('div', 'row fade-in');
  const paused = el('span', 'dots');
  const hidden = el('i', 'shimmer', false);
  const stale = el('div', 'old');
  stale.attrs['data-cx-compare-moving'] = '3';
  const shimmer = el('span', 'loading-shimmer');
  global.document = {
    querySelectorAll: () => made.filter((e) => 'data-cx-compare-moving' in e.attrs),
    getAnimations: () => [anim(spinner, 'spin', Infinity), anim(fading, 'fade', 300), anim(paused, 'dots', Infinity, 'paused'),
      anim(hidden, 'shimmer', Infinity), anim(spinner, 'pulse', Infinity), anim(shimmer, 'shimmer', Infinity)],
  };
  try {
    assert.deepEqual(MOVING(), ['spin on svg.animate-spin.size-4', 'shimmer on span.loading-shimmer']);
  } finally { delete global.document; }
  assert.equal(spinner.attrs['data-cx-compare-moving'], '0', 'each marked with its place in the list');
  assert.equal(shimmer.attrs['data-cx-compare-moving'], '1');
  for (const e of [fading, paused, hidden, stale]) assert.ok(!('data-cx-compare-moving' in e.attrs), `${e.className} is not marked`);
});
