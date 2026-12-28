// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The end of a Codex reply as it streams (src/engines/contract.js `textEnd`): an agent message whose words streamed
 * (item/agentMessage/delta) gives a textEnd naming it with its item/completed, so that a page does not hold back the
 * reply's last paragraph from the message's end to the next item's start, or to the turn's end; so does one that came
 * whole with its item/completed, after its text. One that only lists the model's questions, a reasoning item, a
 * sub-agent's work and a replayed message give none. Notifications are shaped like those of Codex's app-server; ids and words are made up.
 */
const path = require('path');

module.exports = async ({ eq, bad, root }) => {
  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  /* One live mapper with turn t1 running: `n` sends it a notification of that turn. */
  const live = () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5000, solicited: () => true });
    const n = (method, p = {}) => m.handle(method, { threadId: 'th', turnId: 't1', ...p });
    n('turn/started', { turn: { id: 't1' } });
    return { got, n };
  };
  const ends = (evs) => evs.filter((e) => e.type === 'textEnd');
  const message = (id, text, more = {}) => ({ type: 'agentMessage', id, text, ...more });
  const T = 1797000086000;
  const cmd = { type: 'commandExecution', id: 'c1', command: 'echo hi', cwd: '/w', status: 'inProgress', commandActions: [], aggregatedOutput: null, exitCode: null,
    durationMs: null, processId: null, source: 'agent' };
  const page = (evs) => vm.reduceAll(evs, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
  const lastRow = (s) => s.items[s.items.length - 1];

  await section('a streamed message', async () => {
    const { got, n } = live();
    n('item/started', { item: message('msg-1', ''), startedAtMs: T });
    n('item/agentMessage/delta', { itemId: 'msg-1', delta: 'Here is the plan.\n\nFirst, ' });
    n('item/agentMessage/delta', { itemId: 'msg-1', delta: 'I run it.' });
    const before = got.length;
    n('item/completed', { item: message('msg-1', 'Here is the plan.\n\nFirst, I run it.'), completedAtMs: T + 3000 });
    eq(got.slice(before), [{ type: 'textEnd', replyId: 'msg-1' }], 'its item/completed gives one textEnd, naming the message, and its words not again');
    const row = lastRow(page(got));
    eq([row.kind, row.text, row.replyId, row.ended], ['text', 'Here is the plan.\n\nFirst, I run it.', 'msg-1', true],
      'the page takes the reply as written whole before the next item starts');
    n('item/started', { item: cmd, startedAtMs: T + 4000 });
    n('item/completed', { item: { ...cmd, status: 'completed', aggregatedOutput: 'hi\n', exitCode: 0, durationMs: 5 }, completedAtMs: T + 5000 });
    n('item/started', { item: message('msg-2', ''), startedAtMs: T + 6000 });
    n('item/agentMessage/delta', { itemId: 'msg-2', delta: 'Done.' });
    n('item/completed', { item: message('msg-2', 'Done.'), completedAtMs: T + 7000 });
    n('turn/completed', { turn: { id: 't1', status: 'completed' } });
    eq(got.filter((e) => ['text', 'textEnd', 'toolCall', 'turnEnd'].includes(e.type)).map((e) => [e.type, e.replyId || null]),
      [['text', 'msg-1'], ['text', 'msg-1'], ['textEnd', 'msg-1'], ['toolCall', null], ['text', 'msg-2'], ['textEnd', 'msg-2'], ['turnEnd', null]],
      'each streamed message ends with one, after its words and before the next item or the turn\'s end');
  });

  await section('a message that came whole', async () => {
    const { got, n } = live();
    n('item/started', { item: message('msg-3', ''), startedAtMs: T });
    const before = got.length;
    n('item/completed', { item: message('msg-3', 'All at once.'), completedAtMs: T + 1000 });
    eq(got.slice(before).map((e) => [e.type, e.delta, e.replyId]), [['text', 'All at once.', 'msg-3'], ['textEnd', undefined, 'msg-3']],
      'its item/completed gives its text and then a textEnd naming it, as the message is whole');
  });

  await section('a message that only lists questions', async () => {
    const { got, n } = live();
    const questions = [{ title: 'Which file?', options: ['a.txt', 'b.txt'] }];
    const listing = 'Which file?\n- a.txt\n- b.txt';
    n('item/started', { item: message('msg-4', '', { questions }), startedAtMs: T });
    n('item/agentMessage/delta', { itemId: 'msg-4', delta: listing });
    const before = got.length;
    n('item/completed', { item: message('msg-4', listing, { questions }), completedAtMs: T + 1000 });
    eq(got.slice(before).map((e) => [e.type, e.kind]), [['other', 'agentMessage']], 'its item/completed gives the questions\' row and no textEnd');
  });

  await section('reasoning', async () => {
    const { got, n } = live();
    n('item/started', { item: { type: 'reasoning', id: 'r1', summary: [], content: [] }, startedAtMs: T });
    n('item/reasoning/summaryTextDelta', { itemId: 'r1', delta: 'Thinking.', summaryIndex: 0 });
    n('item/completed', { item: { type: 'reasoning', id: 'r1', summary: ['Thinking.'], content: [] }, completedAtMs: T + 1000 });
    n('item/started', { item: { type: 'reasoning', id: 'r2', summary: [], content: [] }, startedAtMs: T + 2000 });
    n('item/reasoning/textDelta', { itemId: 'r2', delta: 'Raw thought.', contentIndex: 0 });
    n('item/completed', { item: { type: 'reasoning', id: 'r2', summary: [], content: ['Raw thought.'] }, completedAtMs: T + 3000 });
    eq([got.filter((e) => e.type === 'reasoning').length > 0, ends(got).length], [true, 0], 'a reasoning item that streamed ends with none');
  });

  await section('a message the turn ended in', async () => {
    const { got, n } = live();
    n('item/started', { item: message('msg-5', ''), startedAtMs: T });
    n('item/agentMessage/delta', { itemId: 'msg-5', delta: 'Half a' });
    n('turn/completed', { turn: { id: 't1', status: 'interrupted' } });
    eq(ends(got), [], 'one whose turn ended before it completed ends with none, the turn\'s end drawing it whole');
  });

  /* A sub-agent's messages are on its own thread, which Codex reports to that thread's conversation; the conversation
     that spawned it hears of it only as its calls and activity items. */
  await section('a sub-agent', async () => {
    const { got, n } = live();
    const spawn = { type: 'collabAgentToolCall', id: 'call-1', tool: 'spawnAgent', status: 'inProgress', senderThreadId: 'th', receiverThreadIds: ['child-1'], prompt: 'Look around',
      agentsStates: { 'child-1': { status: 'running', message: null } } };
    n('item/started', { item: spawn, startedAtMs: T });
    n('item/completed', { item: { ...spawn, status: 'completed' }, completedAtMs: T + 1000 });
    n('item/completed', { item: { type: 'subAgentActivity', id: 'act-1', kind: 'completed', agentThreadId: 'child-1', agentPath: 'scout' }, completedAtMs: T + 2000 });
    eq([got.some((e) => e.type === 'subagent'), ends(got).length], [true, 0], 'its work gives subagent events and no textEnd');
  });

  await section('replay', async () => {
    const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 'ta', status: 'completed', startedAt: 1000, completedAt: 1010, items: [
      { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Plan it.' }] },
      message('msg-6', 'Here is the plan.\n\nFirst, I run it.'),
      message('msg-7', 'Done.'),
    ] }] });
    eq([replay.filter((e) => e.type === 'text').map((e) => e.replyId), ends(replay).length], [['msg-6', 'msg-7'], 0], 'a replayed message is whole and has none');
  });
};
