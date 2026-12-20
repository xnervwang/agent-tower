// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the end of the working line while calls run out of view (media/chat.js toolClock): the call's name, how
 * long it has run and since when, or how many run.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const dur = (ms) => `${Math.round(ms / 1000)}s`;
const clock = (ms) => `t${ms}`;

test('a running call out of view is named with how long it has run and since when', () => {
  assert.equal(P.toolClock([{ name: 'shell', at: 4000 }], 10000, dur, clock), 'shell running for 6s (since t4000)');
  assert.equal(P.toolClock([{ name: 'shell', at: 4000 }, { name: 'read', at: 2000 }], 10000, dur, clock), '2 tools running for 8s (since t2000)', 'from the oldest');
  assert.equal(P.toolClock([], 10000, dur, clock), '');
  assert.equal(P.toolClock([{ name: 'shell' }], 10000, dur, clock), '', 'no start, no clock');
  assert.equal(P.toolClock([{ name: 'x', at: 20000 }], 10000, dur, clock), 'x running for 0s (since t20000)', 'a clock that differs a little');
});

test('the working line carries it for the calls of this turn whose rows are not in view', () => {
  assert.match(PAGE, /e\.item\.state === 'running' && head\.turnStartedAt && e\.item\.at >= head\.turnStartedAt/);
  assert.match(PAGE, /return !\(r\.height > 0 && r\.bottom > box\.top && r\.top < box\.bottom\);/, 'a row folded away in Focus view counts as out of view');
  assert.match(PAGE, /const clockWords = P\.toolClock\(out, hostNow\(\), seconds, clock\);/);
  assert.match(PAGE, /const tail = clockWords \? ` · \$\{clockWords\}` : '';/);
  assert.match(PAGE, /tail: el\('span', 'tool-clock'\) \};/, 'in a part of its own of the working line, on every agent\'s page');
  assert.match(PAGE, /put\(w\.tail, tail\);\n\s*w\.tail\.hidden = !tail;/);
});

test('agentTower.chat.turnFigures off hides the tool in front and the calls still running, with the turn\'s figures', () => {
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  assert.match(CSS, /body\[data-off~="turnFigures"\] \.tool-clock \{\n\s*display: none;/);
});

test('in Focus view the working line leaves out the calls out of view: its right end names them (media/focus-view.js clockWords)', () => {
  assert.match(PAGE, /const out = view\.focus \|\| !clocks \? \[\] : ordered\.filter\(\(e\) => e\.item/);
  assert.match(PAGE, /const right = clocks && view\.focus && FV \? FV\.clockWords\(turnCalls\(\), head\.turnStartedAt, hostNow\(\), seconds, clock,/);
});

test('a Claude Code page writes neither, in Focus view or not, matching the Claude Code panel\'s spinner row, which names no call and no time of day', () => {
  assert.match(PAGE, /const clocks = AGENT !== 'Claude Code';/);
  assert.match(PAGE, /const out = view\.focus \|\| !clocks \? \[\] :/, 'no calls out of view to name');
  assert.match(PAGE, /const right = clocks && view\.focus && FV \?/, 'and no right end in Focus view');
});
