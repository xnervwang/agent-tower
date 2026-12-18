// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which of the model's replies (OpenCode's assistant messages) each text, reasoning and tool call belongs to
 * (contract.js replyId). The message ids are made up, in the shape OpenCode 2.x gives them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMapper } = require('../../src/opencode/mapper');

const chunk = (kind, messageId, text) => ({ sessionUpdate: kind, ...(messageId ? { messageId } : {}), content: { type: 'text', text } });
const call = (id, status, extra = {}) => ({ sessionUpdate: status === 'pending' ? 'tool_call' : 'tool_call_update', toolCallId: id, title: 'shell', kind: 'execute', status, rawInput: { command: 'ls' }, ...extra });

test('live: text, reasoning and the calls after them name the reply they are part of', () => {
  let t = 1000;
  const m = createMapper({ now: () => t });
  m.begin('t1', 'look around', 500);
  const evs = [];
  const feed = (at, u) => { t = at; evs.push(...m.update(u)); };
  feed(2000, chunk('agent_thought_chunk', 'msg_A1b2C3:reasoning:0', 'Listing the folder.'));
  feed(3000, chunk('agent_message_chunk', 'msg_A1b2C3', 'Checking the folder now.'));
  feed(3100, call('c1', 'pending'));
  feed(3200, call('c2', 'pending'));
  feed(3300, call('c1', 'in_progress'));
  feed(3400, call('c1', 'completed', { content: [] }));
  feed(3500, call('c2', 'in_progress'));
  feed(3600, call('c2', 'completed', { content: [] }));
  /* The next reply begins with a call: OpenCode names no message for it. */
  feed(4000, call('c3', 'pending'));
  feed(4100, call('c3', 'in_progress'));
  feed(4200, call('c3', 'completed', { content: [] }));
  feed(5000, chunk('agent_message_chunk', 'msg_D4e5F6', 'Done.'));
  const shown = evs.filter((e) => ['text', 'reasoning', 'toolCall'].includes(e.type)).map((e) => [e.type, e.id || e.delta, e.replyId || '', e.at]);
  assert.deepEqual(shown, [
    ['reasoning', 'Listing the folder.', 'msg_A1b2C3', 2000],
    /* How long it thought, given when the words that end the thought come. */
    ['reasoning', '', 'msg_A1b2C3', 3000],
    ['text', 'Checking the folder now.', 'msg_A1b2C3', 3000],
    ['toolCall', 'c1', 'msg_A1b2C3', 3300],
    ['toolCall', 'c2', 'msg_A1b2C3', 3500],
    ['toolCall', 'c3', '', 4100],
    ['text', 'Done.', 'msg_D4e5F6', 5000],
  ]);
});

test('a chunk with no message id, or with a part id, names no reply', () => {
  const m = createMapper({ now: () => 1000 });
  m.begin('t1', 'hi', 500);
  const evs = [
    ...m.update(chunk('agent_message_chunk', '', 'one')),
    ...m.update(call('c1', 'in_progress')),
    ...m.update(chunk('agent_message_chunk', 'prt_X9y8Z7', 'two')),
  ];
  assert.deepEqual(evs.filter((e) => e.type === 'text' || e.type === 'toolCall').map((e) => [e.type, 'replyId' in e]), [['text', false], ['toolCall', false], ['text', false]]);
});

test('a replay names the replies and leaves the times to the export', () => {
  const m = createMapper({ now: () => 1000 });
  m.replayStart();
  const evs = [
    ...m.update(chunk('user_message_chunk', 'msg_U1', 'look around')),
    ...m.update(chunk('agent_thought_chunk', 'msg_A1:reasoning:0', 'Listing.')),
    ...m.update(chunk('agent_message_chunk', 'msg_A1', 'Checking.')),
    ...m.update(call('c1', 'pending')),
    ...m.update(call('c1', 'completed', { content: [] })),
    ...m.replayEnd(),
  ];
  const shown = evs.filter((e) => ['text', 'reasoning', 'toolCall'].includes(e.type));
  assert.deepEqual(shown.map((e) => [e.type, e.replyId]), [['reasoning', 'msg_A1'], ['text', 'msg_A1'], ['toolCall', 'msg_A1']]);
  assert.deepEqual(shown.filter((e) => e.type !== 'toolCall').map((e) => 'at' in e), [false, false]);
});
