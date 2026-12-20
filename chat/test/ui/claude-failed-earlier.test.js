// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, once no subagent on the map is running and none has failed since your last message, the
 * agents pill's hover begins with the subagents that failed before that message, as the Claude Code panel's pill does:
 * "1 agent failed earlier · No agents are working · Click to open the agent map". media/claude-map-states.js
 * failedEarlier() writes that start, and media/chat.js passes the hover text through it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-map-states.js');

const CHAT = fs.readFileSync(path.join(__dirname, '../../media/chat.js'), 'utf8');
const IDLE = 'No agents are working · Click to open the agent map';
const TASK = 'A background task is running · Click to open the agent map';
const map = (...subagents) => ({ shown: true, subagents });

test('the hover names the subagents that failed earlier first once none is running', () => {
  assert.equal(S.failedEarlier(map({ ended: true, status: 'failed' }, { ended: true, status: 'done' }), IDLE), `1 agent failed earlier · ${IDLE}`);
  assert.equal(S.failedEarlier(map({ ended: true, status: 'failed' }, { ended: true, status: 'failed' }), TASK), `2 agents failed earlier · ${TASK}`);
  assert.equal(S.failedEarlier(map({ ended: true, status: 'done' }, { ended: true, status: 'stopped' }), IDLE), IDLE, 'none failed: the hover alone');
});

test('no such start while a subagent is running, or after one has failed since your last message', () => {
  assert.equal(S.failedEarlier(map({ ended: true, status: 'failed' }, { ended: false, status: 'running' }), 'Agents are working · Click to open the agent map'),
    'Agents are working · Click to open the agent map');
  assert.equal(S.failedEarlier(map({ ended: true, status: 'failed' }), 'An agent failed · Click to open the agent map', 1), 'An agent failed · Click to open the agent map');
  assert.equal(S.failedEarlier(null, IDLE), IDLE);
});

test('a Claude Code page passes the pill\'s hover through failedEarlier()', () => {
  assert.match(CHAT, /const tip = MS \? MS\.failedEarlier\(m, said, failures\) : said;\n\s*bgSum\.title = `\$\{bgSum\.textContent\}\\n\$\{tip\}`;/);
  assert.match(CHAT, /const MS = AGENT === 'Claude Code' \? window\.ClaudeMapStates \|\| null : null;/);
});
