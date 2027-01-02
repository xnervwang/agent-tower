// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the stand-in claude program's turns give a call the user declined the result Claude Code gives it
 * (helper/claude-stand-in.js DECLINED): the sentence the Claude Code panel knows as a declined call's own
 * (chat/media/claude-ended-words.js), which the page marks Declined in grey and shows nothing of in the row's box. A
 * sentence the program never writes has the page draw the row as a call that failed, in red, and the pictures of such
 * a turn then show what no user of the program sees.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { DECLINED } = require('./helper/claude-stand-in');
const EW = require('../../../chat/media/claude-ended-words');

const TURNS = path.join(__dirname, 'helper', 'stand-in-turns');

test('the stand-in\'s refusal is the one Claude Code writes, which the panel shows nothing of', () => {
  assert.ok(DECLINED.startsWith('The user doesn\'t want to proceed with this tool use.'), DECLINED);
  assert.equal(EW.shown(DECLINED, []), '', 'the page shows nothing of it in the declined row\'s box');
});

test('no stand-in turn gives a declined call a refusal the program never writes', () => {
  const own = fs.readdirSync(TURNS).filter((n) => n.endsWith('.js'))
    .filter((n) => fs.readFileSync(path.join(TURNS, n), 'utf8').includes('The user refused this call.'));
  assert.deepEqual(own, [], 'turns with "The user refused this call."');
});
