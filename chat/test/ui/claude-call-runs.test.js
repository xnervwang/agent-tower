// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code call that may have run when its refusal ended it, and one cancelled with another call of its reply, as
 * the engine gives them (src/engines/claude/mapper.js ranOutcome): the state keeps `cut` (src/ui/view-model.js), the
 * row ends in Interrupted for it and in Stopped for a cancelled one, and a later toolEnd changes a call's end in place.
 * A call whose result, with no kind, is the program's stop line ends with no word, or Stopped for a change
 * (media/claude-end-words.js declinedWord). A page drawn again from the conversation's events ends a call stopped while
 * its request waited Declined (host/claude-drawn-again.js), its toolEnd too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const CEW = require('../../media/claude-end-words.js');
const vm = require('../../src/ui/view-model');
const { drawnAgain } = require('../../src/host/claude-drawn-again');

const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOP_LINE = '[Request interrupted by user for tool use]';
const edit = { file_path: '/p/a.js', old_string: 'return 1;', new_string: 'return 2;' };

function tools(events, engine = 'claude') {
  const st = vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    ...events, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 99 }], vm.initialState(), 99);
  return st.items.filter((it) => it.kind === 'tool');
}

test('the state keeps that a call may have run, on a Claude Code page only', () => {
  const events = [
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'npm test' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', at: 5 },
    { type: 'toolCall', id: 'c3', name: 'Bash', input: { command: 'git push' }, at: 6 },
    { type: 'toolResult', id: 'c3', content: NO, isError: true, outcome: 'declined', cut: true, at: 7 },
  ];
  assert.deepEqual(tools(events).map((it) => [it.outcome, it.cut]), [['interrupted', true], ['interrupted', undefined], ['declined', undefined]]);
  assert.deepEqual(tools(events, 'opencode').map((it) => it.cut), [undefined, undefined, undefined]);
});

test('its row ends in Interrupted, and one cancelled with another of its reply in Stopped', () => {
  const [cut, cancelled] = tools([
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'npm test' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', at: 5 },
  ]);
  assert.deepEqual(P.outcomeOf('Claude Code', cut), { label: 'Interrupted', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', cancelled), { label: 'Stopped', reason: '' });
  assert.equal(P.endedOut('Claude Code', cut, P.outcomeOf('Claude Code', cut)), '', 'its box shows nothing of the program\'s sentence');
});

test('a toolEnd changes the end of a call whose result came before, on a Claude Code page only', () => {
  const events = [
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolCall', id: 'c2', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', cut: true, beforeRun: true, at: 3 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 4 },
    { type: 'toolEnd', id: 'c2', outcome: 'interrupted', at: 4 },
  ];
  const [first, second] = tools(events);
  assert.deepEqual([second.outcome, second.cut, second.beforeRun], ['interrupted', undefined, undefined]);
  assert.deepEqual([P.outcomeOf('Claude Code', first).label, P.outcomeOf('Claude Code', second).label], ['Interrupted', 'Stopped']);
  const [, other] = tools(events, 'opencode');
  assert.equal(other.outcome, 'interrupted');
  const [, declined] = tools([...events, { type: 'toolEnd', id: 'c2', outcome: 'declined', cut: true, at: 5 }]);
  assert.deepEqual([declined.outcome, declined.cut], ['declined', undefined], 'cut is only for an interrupted call');
});

test('a call whose result is the stop line, with no kind, says nothing, and a change says Stopped', () => {
  const unrecorded = (name, result) => ({ kind: 'tool', name, state: 'error', result, outcome: 'declined', unrecorded: true });
  assert.equal(CEW.declinedWord(unrecorded('Bash', STOP_LINE), 'Declined'), '');
  assert.equal(CEW.declinedWord(unrecorded('Write', STOP_LINE), 'Declined'), 'Stopped');
  assert.equal(CEW.declinedWord(unrecorded('Edit', NO), 'Declined'), 'Not applied');
  assert.equal(CEW.declinedWord(unrecorded('Edit', `${NO} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved.`), 'Declined'), 'Stopped');
  assert.equal(CEW.declinedWord(unrecorded('mcp__tracker__get_issue', STOP_LINE), 'Declined'), 'Failed');
  const [row] = tools([
    { type: 'toolCall', id: 'c1', name: 'Bash', input: { command: 'npm run build' }, at: 2 },
    { type: 'toolResult', id: 'c1', content: STOP_LINE, isError: true, outcome: 'declined', unrecorded: true, at: 3 },
  ]);
  assert.equal(P.endedOut('Claude Code', row, P.outcomeOf('Claude Code', row)), '', 'its box shows nothing');
});

test('drawn again, a call stopped while its request waited is declined, its toolEnd too', () => {
  const events = [
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', cut: true, beforeRun: true, at: 3 },
    { type: 'toolEnd', id: 'c2', outcome: 'interrupted', cut: true, beforeRun: true, at: 4 },
    { type: 'toolResult', id: 'c3', content: NO, isError: true, outcome: 'interrupted', cut: true, at: 5 },
  ];
  assert.deepEqual(drawnAgain(events).map((e) => [e.type, e.outcome, e.cut, e.beforeRun]),
    [['toolResult', 'declined', undefined, undefined], ['toolEnd', 'declined', undefined, undefined], ['toolResult', 'interrupted', true, undefined]]);
});
