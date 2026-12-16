// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code ReportFindings call is the Claude Code panel's Report findings card. Its findings are drawn from the
 * call's input (claude-tool-rows.test.js); the program's answer for them is what tells whether the call's result shows
 * under them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');

const call = (findings, result, extra = {}) => ({ name: 'ReportFindings', state: 'done', input: JSON.stringify({ findings }, null, 2), result, ...extra });
const one = [{ file: 'a.js', line: 3, summary: 'x', failure_scenario: 'y', severity: 'important' }];

test('the program\'s answer for a ReportFindings call counts its findings', () => {
  assert.equal(P.reviewResult(0), 'No findings reported.');
  assert.equal(P.reviewResult(1), '1 finding reported.');
  assert.equal(P.reviewResult(3), '3 findings reported.');
  assert.equal(P.codeReview(call(one, '1 finding reported.')).view.output, false);
  assert.equal(P.codeReview(call(one, '2 findings reported.')).view.output, true, 'a result that does not count them shows under them');
});

test('a ReportFindings row is Report findings; any other call is not one', () => {
  assert.equal(P.codeReview(call(one, '', { state: 'running' })).head.name, 'Report findings', 'named so while it runs');
  assert.equal(P.codeReview({ name: 'Read', state: 'done' }), null);
});
