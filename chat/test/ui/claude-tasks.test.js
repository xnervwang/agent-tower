// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Claude Code's task tools on the page: TaskCreate adds a task by the number its result gives, TaskUpdate
 * sets one's status or words or deletes it, and a TaskUpdate's row shows the conversation's whole task list after it,
 * as a todowrite's row shows its list.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model.js');

const T = 1700000000000;
function claude(events, engine = 'claude') {
  const s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  return vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, ...events], s, T);
}
const create = (id, subject, n) => [{ type: 'toolCall', id, name: 'TaskCreate', input: { subject, description: 'd' }, at: T },
  { type: 'toolResult', id, content: `Task #${n} created successfully: ${subject}`, isError: false, at: T }];
const update = (id, input) => ({ type: 'toolCall', id, name: 'TaskUpdate', input, at: T });

test("a TaskUpdate's row shows the whole task list after it; a TaskCreate's names the task it adds", () => {
  const s = claude([...create('a', 'Read the test', 1), ...create('b', 'Fix x.js', 2), update('c', { taskId: '1', status: 'completed' }), update('d', { taskId: '2', status: 'in_progress' })]);
  const rows = s.items.filter((i) => i.kind === 'tool');
  assert.deepEqual(rows.map((r) => r.summary), ['Read the test', 'Fix x.js', '2 items · 1 done', '2 items · 1 done']);
  assert.equal(rows[0].todos, undefined, 'no list on each TaskCreate');
  assert.deepEqual(rows[3].todos, [{ content: 'Read the test', status: 'completed' }, { content: 'Fix x.js', status: 'in_progress' }]);
  assert.deepEqual(rows[2].todos[1], { content: 'Fix x.js', status: 'pending' }, 'each row keeps the list as it was then');
});

test('TaskUpdate renames or deletes a task, and one it does not know of is named by its number', () => {
  const s = claude([...create('a', 'Read the test', 1), update('b', { taskId: '1', subject: 'Read both tests' }), update('c', { taskId: '7', status: 'in_progress' }), update('d', { taskId: '1', status: 'deleted' })]);
  const rows = s.items.filter((i) => i.name === 'TaskUpdate');
  assert.deepEqual(rows[0].todos, [{ content: 'Read both tests', status: 'pending' }]);
  assert.deepEqual(rows[1].todos.map((t) => t.content), ['Read both tests', 'Task 7']);
  assert.deepEqual(rows[2].todos, [{ content: 'Task 7', status: 'in_progress' }]);
  const none = claude([update('a', { taskId: '1', status: 'deleted' })]).items.find((i) => i.kind === 'tool');
  assert.equal(none.summary, 'No tasks');
  assert.equal(none.todos, undefined);
});

test('a failed TaskCreate adds nothing, and another agent\'s tools of these names are left as they are', () => {
  const s = claude([{ type: 'toolCall', id: 'a', name: 'TaskCreate', input: { subject: 'x' }, at: T }, { type: 'toolResult', id: 'a', content: 'Error', isError: true, at: T }, update('b', { taskId: '1', status: 'completed' })]);
  assert.deepEqual(s.items.filter((i) => i.name === 'TaskUpdate')[0].todos, [{ content: 'Task 1', status: 'completed' }]);
  const other = claude([update('a', { taskId: '1', status: 'completed' })], 'opencode').items.find((i) => i.kind === 'tool');
  assert.equal(other.todos, undefined);
});

test("Claude Code's ToolSearch, which loads the tools it holds back, has no row, nor its result", () => {
  const s = claude([{ type: 'toolCall', id: 'ts', name: 'ToolSearch', input: { query: 'select:WebFetch' }, at: T }, { type: 'toolResult', id: 'ts', content: 'WebFetch loaded', isError: false, at: T },
    { type: 'toolCall', id: 'wf', name: 'WebFetch', input: { url: 'https://example.com' }, at: T }]);
  assert.deepEqual(s.items.filter((i) => i.kind === 'tool').map((i) => i.name), ['WebFetch']);
  const other = claude([{ type: 'toolCall', id: 'ts', name: 'ToolSearch', input: {}, at: T }], 'opencode');
  assert.equal(other.items.filter((i) => i.kind === 'tool').length, 1, "another agent's tool of that name keeps its row");
});
