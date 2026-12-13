// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn the agent began on its own says what began it (turnStart `origin`), and the message the program gave the model
 * for it (a synthetic userMessage with the same `origin`) is drawn as what it is: one line for a background task that
 * ended, a subagent's report or a scheduled prompt, and another conversation's message as a message from it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const NOTICE = '<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n<summary>Background command "Start the long job" completed (exit code 0)</summary>\n</task-notification>\nRead the output file.';

function run(engine, events) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  let t = T0;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}
const lines = (s) => s.items.filter((i) => i.kind === 'notice').map((i) => i.text);

test('a turn begun for a background task that ended shows that task in one line', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: NOTICE, at: T0, synthetic: true, origin: 'task-notification' },
    { type: 'text', delta: 'The job finished.' },
    { type: 'turnEnd', turnId: 'r1', reason: 'endTurn', at: T0 + 5 },
  ]);
  assert.deepEqual(lines(s), ['Background command "Start the long job" completed (exit code 0)']);
  assert.equal(s.items.filter((i) => i.kind === 'user').length, 0, 'it is not drawn as the user\'s message');
  assert.equal(s.items[0].unsolicited, true);
});

test('the turn\'s own line names the origin while no message has come, and the agent by its name', () => {
  const s = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'subagent-report' }]);
  assert.deepEqual(lines(s), ['Claude Code started this turn on its own: a subagent handed back its report.']);
  const t = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'scheduled' }]);
  assert.deepEqual(lines(t), ['Claude Code started this turn on its own, for a scheduled prompt.']);
  const plain = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true }]);
  assert.deepEqual(lines(plain), ['Claude Code started this turn on its own, for a background task or a scheduled prompt.']);
  const oc = run('opencode', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true }]);
  assert.deepEqual(lines(oc), ['OpenCode started this turn on its own, for a background subagent or command.']);
  const other = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'something-else' }]);
  assert.deepEqual(lines(other), ['Claude Code started this turn on its own, for a background task or a scheduled prompt.'], 'an origin it does not know is the plain line');
});

test('a subagent\'s report names the subagent; a report inside a turn still at work adds its line there', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'subagent-report' },
    { type: 'userMessage', text: 'Here is what I found…', at: T0, synthetic: true, origin: 'subagent-report', from: 'Review the retry code' },
  ]);
  assert.deepEqual(lines(s), ['Subagent "Review the retry code" handed back its report.']);
  const inTurn = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0 },
    { type: 'userMessage', text: 'Look at the retries', at: T0 },
    { type: 'userMessage', text: 'Report', at: T0, synthetic: true, origin: 'subagent-report' },
  ]);
  assert.deepEqual(lines(inTurn), ['A subagent handed back its report.']);
  assert.equal(inTurn.items.filter((i) => i.kind === 'user').length, 1, 'only the typed message is the user\'s');
});

test('a scheduled prompt shows what set it and its words', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'scheduled' },
    { type: 'userMessage', text: 'Check the build again.', at: T0, synthetic: true, origin: 'scheduled', wakeup: 'cron' },
  ]);
  assert.deepEqual(lines(s), ['A scheduled task fired: Check the build again.']);
  const own = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'scheduled' },
    { type: 'userMessage', text: '', at: T0, synthetic: true, origin: 'scheduled', wakeup: 'schedule_wakeup' },
  ]);
  assert.deepEqual(lines(own), ['A wake-up the agent set fired.']);
});

test('another conversation\'s message is drawn as a message from it, after the turn\'s own line', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'peer' },
    { type: 'userMessage', text: 'Can you take the tests?', at: T0, synthetic: true, origin: 'peer', from: 'Release desk', messageId: 'm1' },
  ]);
  assert.deepEqual(lines(s), ['Claude Code started this turn on its own, for a message from another conversation.']);
  const msg = s.items.find((i) => i.kind === 'user');
  assert.deepEqual([msg.text, msg.sender, msg.messageId], ['Can you take the tests?', { sourceId: 'claude-code', sessionId: '', title: 'Release desk' }, 'm1']);
  assert.equal(vm.head(s).byMessage, true, 'the turn is a message\'s, not the user\'s');
});

test('a synthetic message without an origin is still left out', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0 },
    { type: 'userMessage', text: 'hook context', at: T0, synthetic: true },
  ]);
  assert.deepEqual(s.items, []);
});
