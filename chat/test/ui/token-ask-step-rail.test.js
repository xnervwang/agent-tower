// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the window step token-ask (test/vscode/chat/lib/token-ask.js) reads the rail of a Codex page 300px wide once a
 * command's approval is answered and the token mode card is back over the message box. The bottom bar is then taller by
 * the card and the message box, and the page places the rail for that height in its next frame (chat.js floatH from a
 * ResizeObserver), before the frame is drawn; a reading taken before that frame still has the rail where the bar's
 * height while the approval waited put it, under the bar's top, which the page never draws. The step reads the rail as
 * the page draws it (railSettled): once it is clear of the bar, or as it stands after RAIL_MS, which still fails a rail
 * that stays under the bar or does not show.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const LIB = path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib');
const STEP = require(path.join(LIB, 'token-ask.js'));
const { until } = require(path.join(LIB, 'window.js'));

/* A reading (readYield) of the page 300px wide and 716px high with the card back over the box and nothing waiting: the
   bar's top 319.5px down the page and the rail, 166px high, ending `railBottom` down it, or not shown (null). Before the
   page's next frame the rail ends at 396px, where the bar's height while the approval waited put it; placed for the
   bar's height now, at 315px. */
const reading = (railBottom) => ({
  agent: 'Codex', width: 300, height: 716, marked: false, card: true, cardRoom: 200, request: null, answers: [],
  barTop: 319.5, rail: railBottom === null ? null : { top: railBottom - 166, bottom: railBottom, height: 166 }, railBottom,
});
const BEFORE = reading(396);
const PLACED = reading(315);
/* A `read` giving each reading of `list` in turn, then the last one each time after. */
const reads = (list) => { let i = 0; return async () => list[Math.min(i++, list.length - 1)]; };

test("a reading taken before the page placed the rail for the card is not taken for the rail's place", async () => {
  assert.equal(STEP.railClear(BEFORE), false, "the rail ending under the bar's top is not clear of it");
  assert.equal(STEP.railClear(PLACED), true, "ending 4px over the bar's top it is");
  const got = await STEP.railSettled(reads([BEFORE, BEFORE, PLACED]), until, 2000);
  assert.equal(got.first, BEFORE, 'the first reading is kept, for the step to note');
  assert.equal(got.settled, PLACED, 'the rail is read once the page has placed it');
  const once = await STEP.railSettled(reads([PLACED]), until, 2000);
  assert.equal(once.first, once.settled, 'a rail placed at the first reading is read once');
});

test('a rail that stays under the bar, ends less than 4px over it or does not show still fails the check', async () => {
  const under = await STEP.railSettled(reads([BEFORE]), until, 300);
  assert.equal(STEP.railClear(under.settled), false, 'still under the bar when the wait is over');
  const gone = await STEP.railSettled(reads([reading(null)]), until, 300);
  assert.equal(STEP.railClear(gone.settled), false, 'not shown when the wait is over');
  assert.equal(STEP.railClear(reading(316.5)), false, "ending 3px over the bar's top");
  assert.equal(STEP.railClear(reading(316)), true, "ending 4px over it less the half pixel a scaled screen moves an edge by");
  assert.ok(STEP.RAIL_MS > 0 && STEP.RAIL_MS <= 3000, 'the wait is bounded, as cx-railcard bounds its own');
});

test('the step reads the rail through railSettled and checks that reading, not one taken as the card comes back', () => {
  const src = STEP.run.toString();
  assert.match(src, /= await railSettled\(\(\) => yieldOf\(fa\), until\);/, 'the reading after the approval goes through railSettled');
  assert.match(src, /check\(railClear\(calm\), 'with the card over the box and no request, the rail shows and ends 4px over the bottom bar\\'s top/,
    'the check is on the reading railSettled gives');
  assert.doesNotMatch(src, /const calm = await yieldOf\(fa\);/, 'no single reading is taken for the rail');
});
