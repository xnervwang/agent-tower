// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The long run's source map reading (sourcemap.js), on a made-up map of two generated lines. */
const test = require('node:test');
const assert = require('node:assert');
const S = require('./sourcemap');

/* Line 0: column 0 is a.js 0:0 named foo, column 2 a.js 0:2; line 1: column 0 is b.js 1:2 named bar. */
const MAP = { version: 3, sources: ['a.js', 'b.js'], names: ['foo', 'bar'], mappings: 'AAAAA,EAAE;ACCAC' };

test('the numbers of a segment are read from their base-64 digits', () => {
  assert.deepStrictEqual(S.vlqs('AAAAA'), [0, 0, 0, 0, 0]);
  assert.deepStrictEqual(S.vlqs('EAAE'), [2, 0, 0, 2]);
  assert.deepStrictEqual(S.vlqs('D'), [-1]);
  assert.deepStrictEqual(S.vlqs('gB'), [16]);
});

test('a place maps to the last segment of its line at or before its column', () => {
  const m = S.create(MAP);
  assert.deepStrictEqual(m.at(0, 0), { source: 'a.js', line: 0, column: 0, name: 'foo' });
  assert.deepStrictEqual(m.at(0, 1), { source: 'a.js', line: 0, column: 0, name: 'foo' });
  assert.deepStrictEqual(m.at(0, 5), { source: 'a.js', line: 0, column: 2, name: '' });
  assert.deepStrictEqual(m.at(1, 3), { source: 'b.js', line: 1, column: 2, name: 'bar' });
  assert.strictEqual(m.at(2, 0), null);
  assert.strictEqual(S.create({}).at(0, 0), null);
});
