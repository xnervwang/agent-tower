// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a Claude Code call you declined or stopped: its row says Declined or Interrupted, as Claude Code's panel
 * marks it, and shows only the words you gave with Deny, not the text Claude Code told the model.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const WITH = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: use tabs, not spaces";

test('a declined or stopped Claude Code call is marked so, with only the words you gave', () => {
  assert.deepEqual(P.declineOf('Claude Code', 'error', NO), { label: 'Declined', reason: '' });
  assert.deepEqual(P.declineOf('Claude Code', 'error', WITH), { label: 'Declined', reason: 'use tabs, not spaces' });
  assert.deepEqual(P.declineOf('Claude Code', 'aborted', '[Request interrupted by user for tool use]'), { label: 'Interrupted', reason: '' });
  assert.equal(P.declineOf('Claude Code', 'error', 'Error: file not found'), null, 'another failure keeps its text');
  assert.equal(P.declineOf('Claude Code', 'done', NO), null, 'nor a call that ran');
  assert.equal(P.declineOf('OpenCode', 'error', NO), null, 'only Claude Code says it this way');
});

test('the row puts the mark in place of its line count, keeps the text it hides as a tooltip, and does not open for it', () => {
  assert.match(PAGE, /const declined = blocked \? null : P\.declineOf\(AGENT, item\.state, item\.result \|\| ''\);\n\s*const result = blocked \? `Auto mode: \$\{blocked\}` : declined \? declined\.reason : item\.result \|\| '';/);
  assert.match(PAGE, /if \(declined\) entry\.state\.textContent = declined\.label;/);
  assert.match(PAGE, /entry\.state\.title = declined \? String\(item\.result \|\| ''\)\.trim\(\) : '';/);
  assert.match(PAGE, /&& !\(declined && !declined\.reason\)\) setOpen\(entry, true\);/, 'a decline with words of yours opens to them');
});
