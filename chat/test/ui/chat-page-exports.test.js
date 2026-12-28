// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The logic module of media/chat.js (window.ChatPage) names what it exports in its last statement one name a line, in
 * sorted order, so that two changes that each export a new name add their lines at two places of the list and do not
 * both change one line.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test('the logic module exports its names one a line, sorted, each once', () => {
  const m = /\n {2}return \{\n((?: {4}[A-Za-z_$][\w$]*,\n)+) {2}\};\n\}\)\);\n/.exec(SRC);
  assert.ok(m, 'its last statement is return { with a name on each line }');
  const listed = m[1].trim().split('\n').map((l) => l.trim().replace(/,$/, ''));
  const sorted = [...listed].sort();
  assert.deepEqual(listed, sorted, 'in sorted order (Array.prototype.sort)');
  assert.equal(new Set(listed).size, listed.length, 'each once');
  assert.deepEqual(Object.keys(P), listed, 'and that is what require gives');
});
