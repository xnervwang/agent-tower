// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The share of the column's height the low-view window step (lib/claude-view-under.js) lays the chat's group out at:
 * never one that leaves the group under it lower than VS Code's least height of a group.
 */
const test = require('node:test');
const assert = require('node:assert');
const { shareOf, LEAST_GROUP } = require('./lib/claude-view-under');

test('a share that leaves the lower group under its least height lays the chat\'s group out whole', () => {
  assert.ok(LEAST_GROUP >= 70);
  assert.strictEqual(shareOf(0.97, 790), 1);
  assert.strictEqual(shareOf(1 - (LEAST_GROUP - 1) / 790, 790), 1);
  assert.strictEqual(shareOf(1.2, 790), 1);
});

test('a share that leaves the lower group its least height is kept, within 12% and the whole', () => {
  assert.strictEqual(shareOf(0.84, 790), 0.84);
  assert.strictEqual(shareOf(1 - (LEAST_GROUP + 1) / 790, 790), 1 - (LEAST_GROUP + 1) / 790);
  assert.strictEqual(shareOf(0.05, 790), 0.12);
});
