// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The pages' style sheets and scripts hold no line a merge or an editing tool left behind (<<<<<<<, =======, >>>>):
 * in a style sheet such a line makes the browser drop the rule after it, with no error anywhere.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const LEFTOVER = /^(?:<{7}|={7}$|>{4})/m;

test('no leftover merge or edit markers in the pages\' style sheets and scripts', () => {
  const found = [];
  for (const name of fs.readdirSync(MEDIA)) {
    if (!/\.(css|js)$/.test(name)) continue;
    const lines = fs.readFileSync(path.join(MEDIA, name), 'utf8').split('\n');
    lines.forEach((line, i) => { if (LEFTOVER.test(line)) found.push(`${name}:${i + 1}: ${line.slice(0, 40)}`); });
  }
  assert.deepEqual(found, []);
});
