// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The long run's chart axes (chart.js): every sample and the fitted line fall inside them. */
const test = require('node:test');
const assert = require('node:assert');
const C = require('./chart');

test('the ticks reach past both ends of the range', () => {
  for (const [lo, hi, want] of [[0, 0.501, 3], [133.8, 452.4, 5], [0, 4.4, 5], [2.2, 2.31, 5], [0, 268 / 60, 5]]) {
    const t = C.ticks(lo, hi, want);
    assert.ok(t.lo <= lo, `lo ${t.lo} for ${lo}`);
    assert.ok(t.hi >= hi, `hi ${t.hi} for ${hi}`);
    assert.deepStrictEqual(t.values[0], t.lo);
    assert.deepStrictEqual(t.values[t.values.length - 1], t.hi);
  }
});

test('a range that ends on a tick gets no tick after it', () => {
  assert.deepStrictEqual(C.ticks(0, 0.4, 3).values, [0, 0.2, 0.4]);
  assert.deepStrictEqual(C.ticks(100, 400, 5).values, [100, 200, 300, 400]);
});

test('the value axis takes in the fitted line where it ends above the samples', () => {
  const points = [0.2, 0.3, 0.4, 0.5].map((t, i) => ({ t, v: [100, 200, 300, 350][i], kind: 'sample' }));
  const fit = { slope: 1000, intercept: -100 };
  assert.ok(C.range({ points, fit, warmupHours: 0.2 }).hi >= fit.intercept + fit.slope * 0.5);
  assert.ok(C.range({ points, fit, warmupHours: 0.2 }).lo <= 100);
  assert.ok(Buffer.isBuffer(C.draw({ title: 'T', points, fit, warmupHours: 0.2 })));
});
