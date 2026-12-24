// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Claude Code mapper's records of the messages of a turn (src/engines/claude/mapper.js): what was streamed of each
   message and the usage message_start gave it are let go of together as a turn ends, so that a conversation kept open
   for days does not keep one of each for every model call it made. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MAPPER = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'engines', 'claude', 'mapper.js'), 'utf8');

test('each place that lets go of what was streamed at a turn\'s end lets go of the messages\' usage too', () => {
  const clears = MAPPER.split('\n').map((line, i, all) => [line.trim(), (all[i + 1] || '').trim()]).filter(([line]) => line === 'streamed.clear();');
  assert.ok(clears.length >= 2, 'the end of a turn, and of a turn the program ran of its own');
  for (const [, next] of clears) assert.equal(next, 'started.clear();');
});

test('the usage is kept only as message_start gives it', () => {
  assert.equal((MAPPER.match(/\bstarted\.set\(/g) || []).length, 1);
  assert.match(MAPPER, /if \(ev\.type === 'message_start' && ev\.message && ev\.message\.usage && !msg\.parent_tool_use_id\) started\.set\(key, ev\.message\.usage\);/);
});
