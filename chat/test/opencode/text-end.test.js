// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode says over ACP when a reply's text comes but not when it is whole, so the mapper gives the textEnd of
 * src/engines/contract.js itself, live: before whatever comes next that is not more of that text, the earliest being
 * the pending tool_call OpenCode sends as the model starts writing a call's input (src/opencode/mapper.js). A page
 * that holds back the end of a reply then draws it at once, not when the call's row comes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMapper } = require('../../src/opencode/mapper');
const vm = require('../../src/ui/view-model');

const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const chunk = (kind, messageId, text) => ({ sessionUpdate: kind, messageId, content: { type: 'text', text } });
const say = (mid, text) => chunk('agent_message_chunk', mid, text);
const think = (mid, text) => chunk('agent_thought_chunk', mid, text);
const pendingCall = (id) => ({ sessionUpdate: 'tool_call', toolCallId: id, title: 'write', kind: 'edit', status: 'pending', rawInput: {} });
const running = (id) => ({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'in_progress', rawInput: { filePath: '/w/a.txt', content: 'x' } });
const done = (id) => ({ sessionUpdate: 'tool_call_update', toolCallId: id, status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'Wrote it.' } }] });

/* The events of a live turn: `steps` are updates, 'end' for its end, or a function given the mapper that returns events. */
function live(steps, end = { stopReason: 'end_turn' }) {
  let t = T0;
  const m = createMapper({ now: () => t });
  const out = [...m.begin('t1', 'Write it.', T0)];
  for (const u of steps) {
    t += 1000;
    if (u === 'end') out.push(...(end instanceof Error ? m.end(null, end) : m.end(end)));
    else if (typeof u === 'function') out.push(...u(m));
    else out.push(...m.update(u));
  }
  return { m, out };
}
const shape = (out) => out.map((e) => (e.type === 'textEnd' ? `textEnd(${e.replyId || ''})` : e.type));

test('a reply\'s text is whole when the model starts writing a call: one textEnd with its reply, before the call is named', () => {
  const { out } = live([say('msg_a1', 'I will write '), say('msg_a1', 'the file.'), pendingCall('call_1'), running('call_1'), done('call_1')]);
  assert.deepEqual(shape(out), ['turnStart', 'userMessage', 'text', 'text', 'textEnd(msg_a1)', 'toolCall', 'toolResult']);
  assert.deepEqual(out[4], { type: 'textEnd', replyId: 'msg_a1' }, 'no time or other field: only the reply it closes');
});

test('the page marks the reply\'s text row whole as soon as the pending call comes, while no call row is drawn yet', () => {
  const { out } = live([say('msg_a1', 'I will write the file.'), pendingCall('call_1')]);
  let s = vm.reduce(null, { type: 'ui.agent', engine: 'opencode' });
  for (const ev of out) s = vm.reduce(s, ev, T0);
  const last = s.items[s.items.length - 1];
  assert.equal(last.kind, 'text');
  assert.equal(last.ended, true);
  assert.equal(s.items.some((it) => it.kind === 'tool'), false);
});

test('thinking gives no textEnd, and the text after a thought ends at the next thought, a call or the turn\'s end', () => {
  const thoughtOnly = live([think('msg_a1:reasoning:0', 'Hmm.'), pendingCall('call_1'), running('call_1'), done('call_1'), 'end']).out;
  assert.equal(thoughtOnly.some((e) => e.type === 'textEnd'), false, 'a thought followed by a call');
  const mixed = live([think('msg_a1:reasoning:0', 'Hmm.'), say('msg_a1', 'First.'), think('msg_a1:reasoning:1', 'More.'), say('msg_a1', 'Second.'), 'end']).out;
  assert.deepEqual(shape(mixed).filter((x) => x !== 'reasoning'), ['turnStart', 'userMessage', 'text', 'textEnd(msg_a1)', 'text', 'textEnd(msg_a1)', 'turnEnd']);
  const before = mixed.findIndex((e) => e.type === 'textEnd');
  assert.equal(mixed[before + 1].type, 'reasoning', 'the first textEnd goes before the thinking that ends the text');
});

test('one textEnd for each run of text: none between chunks of one reply, one for each reply when the next reply\'s text comes', () => {
  const { out } = live([say('msg_a1', 'One, '), say('msg_a1', 'two, '), say('msg_a1', 'three.'), say('msg_a2', 'Next reply.'), 'end']);
  assert.deepEqual(shape(out), ['turnStart', 'userMessage', 'text', 'text', 'text', 'textEnd(msg_a1)', 'text', 'textEnd(msg_a2)', 'turnEnd']);
});

test('a usage, title or retry update ends nothing; a permission request, a compaction or a note for the model does', () => {
  const quiet = live([
    say('msg_a1', 'Still '),
    { sessionUpdate: 'usage_update', used: 100, size: 1000 },
    { sessionUpdate: 'session_info_update', title: 'Writing a file' },
    { sessionUpdate: 'session_info_update', _meta: { 'opencode/retry': null } },
    say('msg_a1', 'writing.'),
  ]).out;
  assert.equal(quiet.some((e) => e.type === 'textEnd'), false);

  const asked = live([say('msg_a1', 'I need to write it.'), (m) => m.permission('p1', { toolCallId: 'call_1', title: 'write', kind: 'edit', rawInput: { filePath: '/w/a.txt' } }).events]).out;
  assert.deepEqual(shape(asked), ['turnStart', 'userMessage', 'text', 'textEnd(msg_a1)', 'toolCall', 'permission']);

  const compacted = live([say('msg_a1', 'Long reply.'), { sessionUpdate: 'compaction_update', compactionId: 'k1', status: 'in_progress' }]).out;
  assert.deepEqual(shape(compacted), ['turnStart', 'userMessage', 'text', 'textEnd(msg_a1)', 'compaction']);

  const noted = live([say('msg_a1', 'A reply.'), { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'For the model.', annotations: { audience: ['assistant'] } } }]).out;
  assert.deepEqual(shape(noted), ['turnStart', 'userMessage', 'text', 'textEnd(msg_a1)', 'userMessage']);
});

test('a call already named ends nothing when its progress comes among the next reply\'s text', () => {
  const { out } = live([pendingCall('call_1'), running('call_1'), say('msg_a2', 'While it runs, '), { sessionUpdate: 'tool_call_update', toolCallId: 'call_1', status: 'in_progress' }, say('msg_a2', 'more words.'), done('call_1')]);
  assert.deepEqual(shape(out), ['turnStart', 'userMessage', 'toolCall', 'text', 'text', 'textEnd(msg_a2)', 'toolResult']);
});

test('a turn that failed or was stopped while its text was written gives no textEnd: that text was cut off', () => {
  const stopped = live([say('msg_a1', 'Half a sen'), 'end'], new Error('The operation was aborted.')).out;
  assert.equal(stopped.some((e) => e.type === 'textEnd'), false);
  assert.equal(stopped[stopped.length - 1].reason, 'aborted');
  const failed = live([say('msg_a1', 'Half a sen'), 'end'], new Error('Service unavailable')).out;
  assert.equal(failed.some((e) => e.type === 'textEnd'), false);
  const next = live([say('msg_a1', 'Half a sen'), 'end', (m) => m.begin('t2', 'Go on.', T0 + 10000), say('msg_b1', 'Go on.'), (m) => m.end({ stopReason: 'end_turn' })], new Error('The operation was aborted.')).out;
  assert.deepEqual(next.filter((e) => e.type === 'textEnd'), [{ type: 'textEnd', replyId: 'msg_b1' }], 'the cut text does not end in the next turn');
});

test('a replay gives no textEnd: its text is whole', () => {
  const m = createMapper({ now: () => T0 });
  m.replayStart();
  const out = [
    ...m.update(chunk('user_message_chunk', 'msg_u1', 'Write it.')),
    ...m.update(say('msg_a1', 'I will write the file.')),
    ...m.update({ ...pendingCall('call_1'), status: 'completed', rawInput: { filePath: '/w/a.txt' }, content: [] }),
    ...m.update(say('msg_a1', 'Done.')),
    ...m.update(chunk('user_message_chunk', 'msg_u2', 'Thanks.')),
    ...m.update(say('msg_a2', 'You are welcome.')),
    ...m.replayEnd(),
  ];
  assert.ok(out.filter((e) => e.type === 'text').length >= 3);
  assert.equal(out.some((e) => e.type === 'textEnd'), false);
});

test('a conversation host that takes the program on mid-reply ends the text the last host saw being written', () => {
  const a = live([say('msg_a1', 'Half way')]).m;
  const b = createMapper({ now: () => T0 + 5000 });
  b.restore(JSON.parse(JSON.stringify(a.snapshot())));
  assert.deepEqual(shape(b.update(pendingCall('call_1'))), ['textEnd(msg_a1)']);
});
