// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks that the window step of a Claude Code page's tips (lib/claude-page-tip.js) reads a page laid out at level 0 as
   strictly as before, and accepts what a window zoomed out to level -2 draws, where a screen pixel is 1.44 page
   pixels: a tip's 1px edge read as 1.44px, a dashed 1px ring drawn 1.44px wide and 1.44px inside its edge, and the
   effort slider's tip over the slider where its thicker edges leave it too little room under the slider. The readings
   at level -2 are those such a window gives. */
const test = require('node:test');
const assert = require('node:assert/strict');

const TIP = require('./lib/claude-page-tip');

const ZOOMED = 1.44;

/* A tip as readTip reads it in Dark Modern, with an edge `edgeWidth` wide. */
function darkTip(edgeWidth) {
  const want = { bg: 'oklab(0.289291 0.0000108778 0.00000478327)', edge: 'color(srgb 0.644716 0.644715 0.644715 / 0.75)', ink: 'oklab(0.9 0.0000385046 0.0000169277)',
    shadow: 'rgba(0, 0, 0, 0.2) 0px 1px 3px 0px, rgba(0, 0, 0, 0.32) 0px 8px 24px 0px', size: 12 };
  const tip = { shown: true, words: 'Send message', bg: want.bg, edge: want.edge, edgeWidth, radius: '8px', ink: want.ink, shadow: want.shadow,
    size: 12, line: 16.8, pad: '5px 10px', events: 'none' };
  return { tip, want };
}

test('a tip\'s edge is 1px at level 0 and one screen pixel at level -2', () => {
  const flat = darkTip('1px');
  assert.equal(TIP.drawnAsPanel(flat.tip, flat.want, 1), true);
  const zoomed = darkTip('1.44px');
  assert.equal(TIP.drawnAsPanel(zoomed.tip, zoomed.want, ZOOMED), true, 'a 1px edge drawn as one screen pixel');
  assert.equal(TIP.drawnAsPanel(zoomed.tip, zoomed.want, 1), false, 'at level 0 an edge of 1.44px is not a 1px edge');
  const thick = darkTip('2px');
  assert.equal(TIP.drawnAsPanel(thick.tip, thick.want, 1), false);
  assert.equal(TIP.drawnAsPanel(thick.tip, thick.want, ZOOMED), false, 'two page pixels are one screen pixel too many');
  assert.equal(TIP.drawnAsPanel({ ...flat.tip, edge: 'rgb(255, 0, 0)' }, flat.want, 1), false, 'the colours are still the panel\'s');
  assert.equal(TIP.drawnAsPanel({ ...zoomed.tip, radius: '4px' }, zoomed.want, ZOOMED), false, 'and its corners 8px');
  assert.equal(TIP.drawnAsPanel({ ...zoomed.tip, size: 13 }, zoomed.want, ZOOMED), false, 'and its words 12px, zoomed or not');
});

test('a dashed 1px ring 1px inside the edge, at level 0 and at level -2', () => {
  assert.equal(TIP.dashed1px('1px dashed', 1), true);
  assert.equal(TIP.dashed1px('1.44px dashed', ZOOMED), true);
  assert.equal(TIP.dashed1px('1.44px dashed', 1), false);
  assert.equal(TIP.dashed1px('1px solid', 1), false);
  assert.equal(TIP.dashed1px('1.44px solid', ZOOMED), false);
  assert.equal(TIP.dashed1px('2.88px dashed', ZOOMED), false);
  assert.equal(TIP.dashed1px('', 1), false);
  assert.equal(TIP.inside1px('-1px', 1), true);
  assert.equal(TIP.inside1px('-1.44px', ZOOMED), true);
  assert.equal(TIP.inside1px('-1.44px', 1), false);
  assert.equal(TIP.inside1px('1px', 1), false, 'outside the edge');
  assert.equal(TIP.inside1px('0px', ZOOMED), false);
});

test('the effort slider\'s tip is under it at level 0, and over it at level -2 only where under it leaves less than 8px over the message box', () => {
  /* At level -2: the slider's bottom 42.95px over the message box, the tip 29.66px high with its edges. */
  const zoomed = { el: { box: { left: 268.99, right: 344.97, top: 677.88, bottom: 695.86 } }, tip: { box: { left: 170.98, top: 641.88, width: 194.6, height: 29.66 } },
    composer: { left: 16, right: 358.4, top: 738.81, bottom: 845.12 } };
  assert.equal(TIP.sliderTipUnder(zoomed, ZOOMED), false);
  assert.equal(TIP.sliderTipUnder(zoomed, 1), true, 'at level 0 the tip is under the slider');
  const roomy = { ...zoomed, composer: { ...zoomed.composer, top: 760 } };
  assert.equal(TIP.sliderTipUnder(roomy, ZOOMED), true, 'with the room under the slider the tip is under it, zoomed or not');
  assert.equal(TIP.sliderTipUnder({ ...zoomed, tip: null }, ZOOMED), true, 'with no tip read, under is what is asked');
});
