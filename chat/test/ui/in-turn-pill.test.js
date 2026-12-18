// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands a turn runs, which the background pill counts with its terminals: the view model keeps the latest
 * `runningInTurn` count of the running turn and gives it in head().runningInTurn until the turn ends; the pill's words
 * and dot (media/composer.js) add it to the map's background commands, whatever the agent, and show the pill for it
 * when the host's map has nothing; and media/chat.js passes it through.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const C = require('../../media/composer');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const run = (events, s = codex()) => vm.reduceAll(events, s, 1000);
const map = (o) => ({ shown: true, me: { title: 'T', dot: 'working' }, background: [], detached: [], runs: [], subagents: [], ...o });
const counted = (events) => vm.head(run(events)).runningInTurn;

test('the view model gives the latest count of the running turn, and nothing once the turn is over', () => {
  const start = [{ type: 'turnStart', turnId: 't1', at: 1 }];
  assert.equal(counted(start), undefined, 'no count, no field: the head is as it was');
  assert.equal(counted([...start, { type: 'runningInTurn', count: 1, at: 2 }]), 1);
  assert.equal(counted([...start, { type: 'runningInTurn', count: 1, at: 2 }, { type: 'runningInTurn', count: 2, at: 3 }]), 2, 'each event replaces the one before');
  assert.equal(counted([...start, { type: 'runningInTurn', count: 2, at: 2 }, { type: 'runningInTurn', count: 0, at: 3 }]), undefined, 'a count of 0 clears it');
  assert.equal(counted([...start, { type: 'runningInTurn', count: 1, at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 }]), undefined,
    'the turn\'s end clears it, even with no count of 0 before it');
  assert.equal(counted([...start, { type: 'runningInTurn', count: 1, at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 3 },
    { type: 'turnStart', turnId: 't2', at: 4 }]), undefined, 'the next turn does not start with the stopped one\'s count');
  assert.equal(counted([...start, { type: 'runningInTurn', count: 1, at: 2 }, { type: 'turnStart', turnId: 't2', at: 3 }]), undefined,
    'a turn that starts before the last one\'s end was heard starts with none');
  assert.equal(counted([{ type: 'runningInTurn', count: 3, at: 1 }]), undefined, 'outside a turn it counts for nothing');
  assert.equal(counted([...start, { type: 'runningInTurn', count: -1, at: 2 }]), undefined);
  assert.equal(counted([...start, { type: 'runningInTurn', count: 'x', at: 2 }]), undefined);
});

test('another conversation, and the page drawn again, start from what the view model holds now', () => {
  const ended = run([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'runningInTurn', count: 1, at: 2 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3 }]);
  assert.equal(vm.toView(ended).head.runningInTurn, undefined, 'the page drawn again after the turn has no count');
  assert.equal(vm.head(codex()).runningInTurn, undefined, 'a conversation opened in the tab has none of another\'s');
  const live = run([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'runningInTurn', count: 1, at: 2 }]);
  assert.equal(vm.toView(live).head.runningInTurn, 1, 'the page drawn again while the command runs has it');
});

test('the pill adds the turn\'s commands to its terminals, for any agent', () => {
  assert.equal(C.mapSummary(map({}), 'Codex', 1), '1 terminal');
  assert.equal(C.mapSummary(map({ background: [{}] }), 'Codex', 1), '2 terminals', 'one left running and one in the turn');
  assert.equal(C.mapSummary(map({ subagents: [{}], background: [{}] }), 'Codex', 0), '1 agent · 1 terminal', 'none in the turn: as before');
  assert.equal(C.mapSummary(map({ subagents: [{}], detached: [{}] }), 'Codex', 1), '1 agent · 1 detached · 1 terminal');
  assert.equal(C.mapSummary(map({ subagents: [{}] }), 'Codex'), '1 agent', 'a page that passes no count');
  assert.equal(C.mapSummary(map({}), 'OpenCode', 2), '2 commands');
  assert.equal(C.mapSummary(map({}), 'Claude Code', 1), '1 task');
  assert.equal(C.mapSummary(map({}), 'Codex', -3), '');
});

test('the pill shows for the turn\'s commands when the host\'s map has nothing, and goes with them', () => {
  const only = C.pillMap(null, 1);
  assert.equal(only.shown, true);
  assert.deepEqual([only.background, only.detached, only.runs, only.subagents], [[], [], [], []], 'the map lists no row for them');
  assert.equal(C.mapSummary(only, 'Codex', 1), '1 terminal');
  assert.equal(C.mapDot(only, 1), 'working');
  assert.equal(C.mapDot(C.pillMap(null, 1, { status: 'waiting' }), 1), 'waiting', 'red while the conversation waits for the user');
  assert.deepEqual(C.pillMap(null, 1, { title: 'Run the tests', status: 'working' }).me, { title: 'Run the tests', dot: 'working' },
    'its own row is named as the conversation is');
  assert.equal(C.pillMap(null, 0), null, 'no pill without them');
  const host = map({ background: [{}] });
  assert.equal(C.pillMap(host, 2), host, 'the host\'s map when it has one');
  assert.equal(C.mapDot(map({ me: { dot: 'stopped' } }), 1), 'working');
  assert.equal(C.mapDot(map({ me: { dot: 'stopped' } }), 0), 'idle');
  assert.equal(C.inTurnOf({ runningInTurn: 2 }), 2);
  assert.equal(C.inTurnOf({}), 0);
  assert.equal(C.inTurnOf(null), 0);
});

test('the page counts the turn\'s commands from its head and draws the pill with them', () => {
  assert.match(PAGE, /if \(C\.inTurnOf\(h\) !== inTurn \|\| \(inTurn && !agentMap\)\) \{ inTurn = C\.inTurnOf\(h\); drawMap\(\); \}/,
    'each head that changes the count draws the pill again, and each head while the map is the page\'s own, whose row tells of the head');
  assert.match(PAGE, /const shown = shownMap\(agentMap\);\n\s*const m = C\.pillMap\(shown, inTurn, head\);/);
  assert.match(PAGE, /bgEl\.toggleAttribute\('data-turn-only', !!m && !\(shown && shown\.shown === true\)\);/,
    'a pill there only for the turn\'s commands, when the host\'s map has nothing, is marked data-turn-only for the row under the box');
  assert.match(PAGE, /C\.mapDot\(m, inTurn, failures, AGENT\)/);
  assert.match(PAGE, /C\.mapSummary\(m, AGENT, inTurn, failures\)/);
});
