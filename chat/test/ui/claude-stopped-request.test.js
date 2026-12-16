// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code call whose permission request was still waiting when the user stopped the turn: the engine gives it
 * { outcome: 'interrupted', beforeRun: true } (src/engines/claude/mapper.js resultOutcome), the page's state keeps both
 * (src/ui/view-model.js), and its row ends in Interrupted, as Claude Code's panel ends such a row, where a call stopped
 * while it ran ends in Stopped and a refusal in Declined; its change is named "Stopped: …" for a screen reader
 * (media/claude-diff-name.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../../media/chat.js');
const DN = require('../../media/claude-diff-name.js');
const vm = require('../../src/ui/view-model');

const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const edit = { file_path: '/p/total.js', old_string: 'return a + b;', new_string: 'return a + b + 0;' };

function tools(events) {
  const st = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    ...events, { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 99 }], vm.initialState(), 99);
  return st.items.filter((it) => it.kind === 'tool');
}

test('the state keeps that a stopped call never ran, and only for a stopped call', () => {
  const t = tools([
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', beforeRun: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'make' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', at: 5 },
    { type: 'toolCall', id: 'c3', name: 'Edit', input: edit, at: 6 },
    { type: 'toolResult', id: 'c3', content: NO, isError: true, outcome: 'declined', beforeRun: true, at: 7 },
    { type: 'toolCall', id: 'c4', name: 'Edit', input: edit, at: 8 },
    { type: 'toolResult', id: 'c4', content: NO, isError: true, outcome: 'interrupted', beforeRun: 'yes', at: 9 },
  ]);
  assert.deepEqual(t.map((it) => [it.outcome, it.beforeRun]), [['interrupted', true], ['interrupted', undefined], ['declined', undefined], ['interrupted', undefined]]);
});

test("its row ends in Interrupted, a call stopped while it ran in Stopped and a refusal in Declined, as on Claude Code's panel", () => {
  const [stopped, ran, no] = tools([
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', beforeRun: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Bash', input: { command: 'make' }, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'interrupted', at: 5 },
    { type: 'toolCall', id: 'c3', name: 'Edit', input: edit, at: 6 },
    { type: 'toolResult', id: 'c3', content: NO, isError: true, outcome: 'declined', at: 7 },
  ]);
  assert.deepEqual(P.outcomeOf('Claude Code', stopped), { label: 'Interrupted', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', ran), { label: 'Stopped', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', no), { label: 'Declined', reason: '' });
  assert.deepEqual(P.outcomeOf('Claude Code', { outcome: 'interrupted', beforeRun: true, reason: 'not the user\'s' }), { label: 'Interrupted', reason: '' }, 'with no words of the user\'s under it');
  assert.deepEqual(P.outcomeOf('Claude Code', { outcome: 'declined', beforeRun: true }), { label: 'Declined', reason: '' }, 'beforeRun says nothing on a refusal');
});

test('its change is named as stopped, not as not applied', () => {
  const [stopped, no] = tools([
    { type: 'toolCall', id: 'c1', name: 'Edit', input: edit, at: 2 },
    { type: 'toolResult', id: 'c1', content: NO, isError: true, outcome: 'interrupted', beforeRun: true, at: 3 },
    { type: 'toolCall', id: 'c2', name: 'Edit', input: edit, at: 4 },
    { type: 'toolResult', id: 'c2', content: NO, isError: true, outcome: 'declined', at: 5 },
  ]);
  assert.deepEqual(DN.callEnd(stopped), { stopped: true, notApplied: false });
  assert.deepEqual(DN.callEnd(no), { stopped: false, notApplied: true });
  const change = { path: '/p/total.js', added: 1, removed: 1 };
  assert.equal(DN.nameOf(change, DN.callEnd(stopped)), 'Stopped: Diff of total.js: 1 line added, 1 removed');
  assert.equal(DN.nameOf(change, DN.callEnd(no)), 'Not applied: Diff of total.js: 1 line added, 1 removed');
});
