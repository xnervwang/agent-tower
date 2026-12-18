// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over each row of an OpenCode turn, its words, thinking and calls (src/ui/view-model.js rowFigures), once
 * the conversation is reopened from OpenCode's export: each reply's usage is put after the reply's last event
 * (src/opencode/times.js fillUsage), so a row has the context and cost of the reply it came from, as a live page has
 * them when a usage comes after each reply, and the turn's own line keeps the turn's figures, as a live page has them
 * from the one usage OpenCode reports once the prompt is answered.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMapper } = require('../../src/opencode/mapper');
const times = require('../../src/opencode/times');
const vm = require('../../src/ui/view-model');

const MODEL = 'amazon-bedrock/us.xai.grok-4.7';
const WINDOW = 200000;
const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const ASKED = 'Read the list, then say what it holds.';
/* Two replies of one turn: the first thinks, writes a few words and reads a file, using 10% of the window; the second
   thinks and answers, using 25%. */
const REPLIES = [
  { id: 'msg_a1', thought: 'Read the list first.', words: 'Reading the list.', call: { id: 'call_r1', input: { filePath: '/w/list.txt' }, output: 'alpha' },
    tokens: { input: 19000, output: 900, reasoning: 100, cache: { read: 0, write: 0 } }, cost: 0.02, created: T0 + 1000, done: T0 + 4000 },
  { id: 'msg_a2', thought: 'The list has one line.', words: 'It holds alpha.',
    tokens: { input: 49000, output: 800, reasoning: 200, cache: { read: 0, write: 0 } }, cost: 0.03, created: T0 + 5000, done: T0 + 8000 },
];
const used = (r) => r.tokens.input + r.tokens.output + r.tokens.reasoning;

/* The session/update payloads of reply `r`, as OpenCode streams it live and replays it on session/load. */
function updatesOf(r) {
  const out = [
    { sessionUpdate: 'agent_thought_chunk', messageId: `${r.id}:reasoning:0`, content: { type: 'text', text: r.thought } },
    { sessionUpdate: 'agent_message_chunk', messageId: r.id, content: { type: 'text', text: r.words } },
  ];
  if (r.call) {
    out.push({ sessionUpdate: 'tool_call', toolCallId: r.call.id, title: 'read', kind: 'read', status: 'pending', rawInput: r.call.input });
    out.push({ sessionUpdate: 'tool_call_update', toolCallId: r.call.id, status: 'completed', rawOutput: { output: r.call.output },
      content: [{ type: 'content', content: { type: 'text', text: r.call.output } }] });
  }
  return out;
}

/* The live turn's events, each with its time: OpenCode's usage after each reply (`perReply`), or once for the turn
   as it reports a prompt's. */
function live(perReply) {
  let t = T0;
  const m = createMapper({ now: () => t });
  const out = [];
  const give = (evs) => { for (const ev of evs) out.push({ ev, at: t }); };
  give(m.begin('t1', ASKED, T0, MODEL));
  let cost = 0;
  for (const r of REPLIES) {
    t = r.created;
    for (const u of updatesOf(r)) give(m.update(u));
    cost += r.cost;
    t = r.done;
    if (perReply || r === REPLIES[REPLIES.length - 1]) give(m.update({ sessionUpdate: 'usage_update', used: used(r), size: WINDOW, cost: { amount: cost, currency: 'USD' } }));
  }
  give(m.end({ stopReason: 'end_turn' }));
  return out;
}

/* OpenCode's 2.x export of the conversation. */
const EXPORT = {
  info: {},
  messages: [
    { id: 'msg_u1', type: 'user', time: { created: T0 }, text: ASKED },
    ...REPLIES.map((r) => ({
      id: r.id, type: 'assistant', time: { created: r.created, completed: r.done }, model: { id: 'us.xai.grok-4.7', providerID: 'amazon-bedrock', variant: 'default' },
      cost: r.cost, tokens: r.tokens,
      content: [{ type: 'reasoning', text: r.thought, time: { created: r.created + 100, completed: r.created + 1100 } }, { type: 'text', text: r.words },
        ...(r.call ? [{ type: 'tool', id: r.call.id, name: 'read', time: { created: r.done - 500, completed: r.done } }] : [])],
    })),
    { id: 'msg_i1', type: 'idle', time: { created: T0 + 8100 }, outcome: 'succeeded' },
  ],
};

/* The replayed turn's events, filled from the export as src/opencode/index.js replayInto() fills them. */
function replayed() {
  const m = createMapper({ now: () => T0 + 60000 });
  m.replayStart();
  const events = [];
  const metas = [];
  const give = (u) => { for (const e of m.update(u)) { events.push(e); metas.push({ mid: u.messageId, call: u.toolCallId }); } };
  give({ sessionUpdate: 'user_message_chunk', messageId: 'msg_u1', content: { type: 'text', text: ASKED } });
  for (const r of REPLIES) for (const u of updatesOf(r)) give(u);
  for (const e of m.replayEnd()) { events.push(e); metas.push({}); }
  const look = times.lookupOf(EXPORT);
  return times.fillUsage(times.fillTurns(times.fillTimes(events, metas, look), metas, look), metas, look).events;
}

const START = [{ type: 'ui.agent', engine: 'opencode' }, { type: 'ui.model', model: { id: MODEL, name: 'Grok 4.7', contextWindow: WINDOW } }];
function drawLive(feed) {
  let s = null;
  for (const ev of START) s = vm.reduce(s, ev, T0);
  for (const { ev, at } of feed) s = vm.reduce(s, ev, at);
  return s;
}
const drawReplay = (events) => vm.reduceAll([...START, ...events], null, T0 + 60000);
/* The figures over each row of words, thinking and calls, in their order, and those of the turn's own line. */
const rowsOf = (s) => s.items.filter((it) => ['text', 'reasoning', 'tool'].includes(it.kind)).map((it) => [it.kind, it.kind === 'tool' ? it.callFigures : it.rowModel]);
const lineOf = (s) => s.items.filter((it) => it.kind === 'figures').map((it) => it.text);

test('a reopened turn\'s rows have the figures of the reply each came from, as the live rows have', () => {
  const shown = drawLive(live(true));
  const again = drawReplay(replayed());
  const rows = rowsOf(shown);
  assert.equal(rows.length, 5, 'two thinking rows, two rows of words and a call');
  assert.deepEqual(rowsOf(again), rows);
  assert.match(rows[0][1], /^ctx 10% · cost \$0\.02 · /, 'the first reply\'s thinking');
  assert.deepEqual(rows.slice(0, 3).map((r) => r[1]), Array(3).fill(rows[0][1]), 'its words and its call');
  assert.match(rows[3][1], /^ctx 25% · cost \$0\.05 · /, 'the second reply\'s thinking, with the cost so far');
  assert.equal(rows[4][1], rows[3][1]);
  assert.deepEqual(lineOf(again), lineOf(shown));
});

test('the turn\'s line has the turn\'s figures whether OpenCode reported one usage for the turn or one for each reply', () => {
  const once = drawLive(live(false));
  const again = drawReplay(replayed());
  assert.deepEqual(lineOf(again), lineOf(once));
  assert.match(lineOf(once)[0], /ctx 25% · cost \$0\.05/);
});

test('a reply with no row of its own adds its cost to the next reply\'s usage, and one after the last to the last', () => {
  const look = times.lookupOf({ info: {}, messages: [
    { id: 'msg_u', type: 'user', time: { created: 1 } },
    { id: 'msg_x0', type: 'assistant', time: { created: 2, completed: 3 }, cost: 0.01, tokens: { input: 10, output: 1 } },
    { id: 'msg_x1', type: 'assistant', time: { created: 4, completed: 5 }, cost: 0.02, tokens: { input: 20, output: 2 } },
    { id: 'msg_x2', type: 'assistant', time: { created: 6, completed: 7 }, cost: 0.04, tokens: { input: 40, output: 4 } },
  ] });
  const events = [{ type: 'turnStart', turnId: 't' }, { type: 'userMessage', text: 'x', messageId: 'msg_u' }, { type: 'text', delta: 'one' }, { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 9 }];
  const out = times.fillUsage(events, [{}, {}, { mid: 'msg_x1' }, {}], look);
  assert.deepEqual(out.events.map((e) => e.type), ['turnStart', 'userMessage', 'text', 'usage', 'turnEnd']);
  const u = out.events[3];
  assert.ok(Math.abs(u.costUsd - 0.07) < 1e-9, 'the cost of all three');
  assert.equal(u.contextUsed, 44, 'the context of the newest');
  assert.equal(u.at, 9, 'the turn\'s last usage, at its end');
  assert.equal(out.metas.length, out.events.length);
});
