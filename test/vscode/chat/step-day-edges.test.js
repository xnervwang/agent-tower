// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks what two window steps expect of a time or a tip the page works out from its own clock, at the moments a day or
   a year turns over while the step runs, which the window cannot be made to reach: lib/live-rows.js SPAN against the
   span the page writes (chat/media/kit.js stamp, then the end's clock) for a start on another day and in another year,
   and lib/tower-tips.js dayTips against the tip a page drew before midnight and that is read after it. */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const { SPAN } = require('./lib/live-rows');
const { dayTips } = require('./lib/tower-tips');
const TT = require(path.join(ROOT, 'chat', 'media', 'tower-tips.js'));

/* chat/media/kit.js loaded in a context whose clock stands at `now`, as the page runs it. */
function kitAt(now) {
  const Real = Date;
  class Fixed extends Real {
    constructor(...a) { if (a.length) super(...a); else super(now); }
    static now() { return now; }
  }
  const ctx = vm.createContext({ Date: Fixed });
  vm.runInContext(`${fs.readFileSync(path.join(ROOT, 'chat', 'media', 'kit.js'), 'utf8')}\nthis.kit = agentTowerKit;`, ctx);
  return ctx.kit;
}
const p2 = (n) => String(n).padStart(2, '0');
/* The end of a span as chat/media/chat.js clock() writes it. */
const clock = (ms) => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; };
const spanAt = (start, end, now) => `${kitAt(now).stamp(start)}→${clock(end)}`;

test('SPAN takes the span the page writes for a start today, on another day of this year and in the year before', () => {
  const at = (y, mo, d, h, mi, s) => new Date(y, mo - 1, d, h, mi, s).getTime();
  const today = spanAt(at(2026, 6, 15, 12, 0, 1), at(2026, 6, 15, 12, 0, 4), at(2026, 6, 15, 12, 0, 5));
  const yesterday = spanAt(at(2026, 6, 14, 23, 59, 58), at(2026, 6, 15, 0, 0, 2), at(2026, 6, 15, 0, 0, 3));
  const lastYear = spanAt(at(2026, 12, 31, 23, 59, 58), at(2027, 1, 1, 0, 0, 2), at(2027, 1, 1, 0, 0, 3));
  assert.deepEqual([today, yesterday, lastYear], ['12:00:01→12:00:04', '06/14 23:59:58→00:00:02', '2026/12/31 23:59:58→00:00:02']);
  assert.deepEqual([today, yesterday, lastYear].map((s) => SPAN.test(s)), [true, true, true]);
  assert.deepEqual(['6/14 23:59:58→00:00:02', '12:00:01→', '2026/12/31 23:59:58'].map((s) => SPAN.test(s)), [false, false, false],
    'and nothing else');
});

test("dayTips gives the day's tip alone within one day, and both days' tips for a page drawn before midnight and read after it", () => {
  let d = TT.dayOf(new Date(2026, 11, 31, 12));
  while (TT.pick(d, []).id === TT.pick(d + 1, []).id) d++;
  const before = TT.pick(d, []).id, after = TT.pick(d + 1, []).id;
  assert.deepEqual(dayTips(d, d, []), [before]);
  assert.deepEqual(dayTips(d, d + 1, []), [before, after]);
  /* A page drew day d's tip at 23:59 and is read at 00:00 on day d + 1, when the day's pick is day d + 1's. */
  const read = { tip: before, day: d + 1 };
  assert.deepEqual([read.tip === TT.pick(read.day, []).id, dayTips(d, read.day, []).includes(read.tip)], [false, true]);
  const skip = [before];
  assert.equal(dayTips(d, d, skip).includes(before), false, 'a tip the reader has put away is not one a day picks');
});
