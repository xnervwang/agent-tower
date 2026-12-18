// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * OpenCode does not report how long a model thought, so Agent Tower works it out: live, the mapper times a thought from
 * its first chunk to the event that ends it and gives the time as a reasoning event without words
 * (src/opencode/mapper.js), and a replay takes it from the reasoning parts of OpenCode's export (src/opencode/times.js
 * fillTimes). Either way the row keeps `durationMs`, so it says "Thought for Ns" live, once the conversation is
 * reopened and when the page is drawn again from the events its host kept.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMapper } = require('../../src/opencode/mapper');
const times = require('../../src/opencode/times');
const { historyFor } = require('../../src/host/history');
const vm = require('../../src/ui/view-model');
const P = require('../../media/chat.js');

const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const chunk = (kind, messageId, text) => ({ sessionUpdate: kind, messageId, content: { type: 'text', text } });
const think = (mid, text) => chunk('agent_thought_chunk', mid, text);
const say = (mid, text) => chunk('agent_message_chunk', mid, text);

/* The events of a live turn and the times they came: `steps` are [ms after T0, update], or [ms, 'end'] for its end. */
function live(steps) {
  let t = T0;
  const m = createMapper({ now: () => t });
  const out = [];
  for (const ev of m.begin('t1', 'Think, then answer.', T0)) out.push({ ev, at: t });
  for (const [ms, u] of steps) {
    t = T0 + ms;
    for (const ev of u === 'end' ? m.end({ stopReason: 'end_turn' }) : m.update(u)) out.push({ ev, at: t });
  }
  return out;
}
const drawn = (feed) => {
  let s = vm.reduce(null, { type: 'ui.agent', engine: 'opencode' });
  for (const { ev, at } of feed) s = vm.reduce(s, ev, at);
  return s;
};
const thoughtsOf = (s) => s.items.filter((it) => it.kind === 'reasoning').map((it) => [it.text, it.durationMs, P.thoughtLabel(false, it.durationMs)]);

test('live: a thought is timed from its first chunk to the text that follows it, and the time survives a redraw of the page', () => {
  const feed = live([[1000, think('msg_a1:reasoning:0', 'Let me look.')], [6000, think('msg_a1:reasoning:0', ' Still looking.')], [13000, say('msg_a1', 'Here it is.')], [14000, 'end']]);
  const timed = feed.map((x) => x.ev).filter((e) => e.type === 'reasoning' && !e.delta);
  assert.deepEqual(timed.map((e) => [e.durationMs, e.replyId]), [[12000, 'msg_a1']], 'one event, before the words');
  assert.equal(feed[feed.findIndex((x) => x.ev === timed[0]) + 1].ev.type, 'text');
  const shown = drawn(feed);
  assert.deepEqual(thoughtsOf(shown), [['Let me look. Still looking.', 12000, 'Thought for 12s']], 'one row, though it thought longer than 10 seconds');
  const again = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, ...historyFor(feed.map((x) => x.ev)).events], null, T0 + 600000);
  assert.deepEqual(thoughtsOf(again), thoughtsOf(shown));
});

test('live: a call, the next reply\'s thinking or the turn\'s end ends a thought, and the replies\' thoughts are timed apart', () => {
  const feed = live([
    [1000, think('msg_a1:reasoning:0', 'Read it first.')],
    [4000, { sessionUpdate: 'tool_call', toolCallId: 'call_1', title: 'read', kind: 'read', status: 'pending', rawInput: { filePath: '/w/a.txt' } }],
    [5000, { sessionUpdate: 'tool_call_update', toolCallId: 'call_1', status: 'in_progress' }],
    [6000, { sessionUpdate: 'tool_call_update', toolCallId: 'call_1', status: 'completed', rawOutput: { output: 'a' } }],
    [7000, think('msg_a2:reasoning:0', 'It says a.')],
    [9000, think('msg_a3:reasoning:0', 'So that is all.')],
    [20000, 'end'],
  ]);
  const evs = feed.map((x) => x.ev);
  assert.deepEqual(evs.filter((e) => e.type === 'reasoning' && !e.delta).map((e) => [e.replyId, e.durationMs]), [['msg_a1', 4000], ['msg_a2', 2000], ['msg_a3', 11000]],
    'the call when it shows, the next reply\'s chunk, the turn\'s end');
  assert.ok(evs.findIndex((e) => e.type === 'reasoning' && !e.delta) < evs.findIndex((e) => e.type === 'toolCall'));
  assert.ok(evs.findIndex((e) => e.durationMs === 11000) < evs.findIndex((e) => e.type === 'turnEnd'));
  assert.deepEqual(thoughtsOf(drawn(feed)).map((r) => r[2]), ['Thought for 4s', 'Thought for 2s', 'Thought for 11s']);
});

test('a thought still open when one host hands the conversation to another is timed by the second host', () => {
  let t = T0;
  const a = createMapper({ now: () => t });
  a.begin('t1', 'Think.', T0);
  t = T0 + 2000;
  a.update(think('msg_a1:reasoning:0', 'Hm.'));
  const b = createMapper({ now: () => t });
  b.restore(JSON.parse(JSON.stringify(a.snapshot())));
  t = T0 + 9000;
  assert.deepEqual(b.update(say('msg_a1', 'Done.')).map((e) => [e.type, e.durationMs]), [['reasoning', 7000], ['text', undefined]]);
});

test('a replay\'s thoughts are timed from the export\'s reasoning parts, and the mapper adds none of its own', () => {
  const EXPORT = { info: {}, messages: [
    { id: 'msg_u1', type: 'user', time: { created: T0 }, text: 'Think, then answer.' },
    { id: 'msg_a1', type: 'assistant', time: { created: T0 + 500, completed: T0 + 20000 }, content: [
      { type: 'reasoning', text: 'Let me look.', time: { created: T0 + 1000, completed: T0 + 9000 } },
      { type: 'reasoning', text: ' Still looking.', time: { created: T0 + 9100, completed: T0 + 13000 } },
      { type: 'text', text: 'Here it is.' }] },
    { id: 'msg_i1', type: 'idle', time: { created: T0 + 20100 }, outcome: 'succeeded' },
  ] };
  const m = createMapper({ now: () => T0 + 600000 });
  m.replayStart();
  const events = [];
  const metas = [];
  const give = (u) => { for (const e of m.update(u)) { events.push(e); metas.push({ mid: u.messageId }); } };
  give({ sessionUpdate: 'user_message_chunk', messageId: 'msg_u1', content: { type: 'text', text: 'Think, then answer.' } });
  give(think('msg_a1:reasoning:0', 'Let me look.'));
  give(think('msg_a1:reasoning:1', ' Still looking.'));
  give(say('msg_a1', 'Here it is.'));
  for (const e of m.replayEnd()) { events.push(e); metas.push({}); }
  assert.equal(events.filter((e) => e.type === 'reasoning' && !e.delta).length, 0);
  const out = times.fillTimes(events, metas, times.lookupOf(EXPORT));
  assert.deepEqual(out.filter((e) => e.type === 'reasoning').map((e) => e.durationMs), [8000, 12000], 'the row\'s second part ends it');
  const again = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, ...out], null, T0 + 600000);
  assert.deepEqual(thoughtsOf(again), [['Let me look. Still looking.', 12000, 'Thought for 12s']]);
  const bare = times.fillTimes(events, metas, times.lookupOf({ messages: EXPORT.messages.map((x) => ({ ...x, content: (x.content || []).map((p) => ({ ...p, time: undefined })) })) }));
  assert.deepEqual(bare.filter((e) => e.type === 'reasoning').map((e) => 'durationMs' in e), [false, false], 'parts with no times give no durations');
});

test('1.x: a replayed reasoning part is found by its own id', () => {
  const look = times.lookupOf({ messages: [
    { info: { id: 'msg_u1', role: 'user', time: { created: 1000 } }, parts: [] },
    { info: { id: 'msg_a1', role: 'assistant', time: { created: 2000, completed: 30000 } }, parts: [
      { id: 'prt_r1', type: 'reasoning', text: 'Hm.', time: { start: 3000, end: 8000 } }, { id: 'prt_t1', type: 'text', text: 'Yes.' }] },
  ] });
  const events = [{ type: 'turnStart', turnId: 'replay-1' }, { type: 'userMessage', text: 'x', messageId: 'msg_u1' }, { type: 'reasoning', delta: 'Hm.' }, { type: 'text', delta: 'Yes.' }, { type: 'turnEnd', turnId: 'replay-1', reason: 'endTurn' }];
  const out = times.fillTimes(events, [{}, {}, { mid: 'prt_r1' }, { mid: 'msg_a1' }, {}], look);
  assert.equal(out[2].durationMs, 5000);
});
