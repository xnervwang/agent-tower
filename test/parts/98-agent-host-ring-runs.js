// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's event ring (src/agent-host/ring.js) with deltas as the engines send them, each with the time
 * it came (`at`) and, from Claude Code and Codex, the reply it is part of (`replyId`) and Codex's `phase`: a run of
 * deltas alike but for their text and time is one entry with the first one's time, a delta of another reply, phase or
 * kind starts another, and what a page draws from the ring (chat/src/ui/view-model.js), read whole or from any number
 * on, is what it draws from the events one by one.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { createRing } = require(path.join(root, 'src', 'agent-host', 'ring.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const T0 = Date.parse('2026-12-15T09:00:00.000Z');
  const at = (s) => T0 + s * 1000;

  /* A turn with a reasoning run, two replies' text runs, a Codex phase change and a call between two text runs. */
  const events = [
    { type: 'userMessage', text: 'Count the files.', at: at(0) },
    { type: 'turnStart', turnId: 't1', at: at(0) },
    { type: 'reasoning', delta: 'Lis', at: at(1), replyId: 'm1' },
    { type: 'reasoning', delta: 'ting ', at: at(2), replyId: 'm1' },
    { type: 'reasoning', delta: 'them.', at: at(3), replyId: 'm1' },
    { type: 'text', delta: 'There ', at: at(4), replyId: 'm1' },
    { type: 'text', delta: 'are ', at: at(5), replyId: 'm1' },
    { type: 'text', delta: 'three.', at: at(6), replyId: 'm1' },
    { type: 'text', delta: 'Checking ', at: at(7), replyId: 'm2' },
    { type: 'text', delta: 'again.', at: at(8), replyId: 'm2' },
    { type: 'toolCall', id: 'c1', name: 'bash', input: { command: 'ls' }, at: at(9), replyId: 'm2' },
    { type: 'toolResult', id: 'c1', content: 'a\nb\nc', isError: false, at: at(10) },
    { type: 'text', delta: 'Still ', at: at(11), phase: 'commentary' },
    { type: 'text', delta: 'three.', at: at(12), phase: 'commentary' },
    { type: 'text', delta: 'Three ', at: at(13), phase: 'final_answer' },
    { type: 'text', delta: 'files.', at: at(14), phase: 'final_answer' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: at(15) },
  ];
  const ring = createRing();
  for (const ev of events) ring.push(ev);

  eq([ring.seq, ring.length], [events.length, 10], 'deltas with their times join: a run of reasoning, two of text for two replies, two for two phases');
  const all = ring.all();
  eq(all.filter((e) => e.type === 'reasoning' || e.type === 'text').map((e) => [e.delta, e.at, e.replyId || e.phase]),
    [['Listing them.', at(1), 'm1'], ['There are three.', at(4), 'm1'], ['Checking again.', at(7), 'm2'], ['Still three.', at(11), 'commentary'], ['Three files.', at(13), 'final_answer']],
    "each run is one event with its text joined and the time and fields of its first delta");
  eq(Object.keys(all[2]), ['type', 'delta', 'at', 'replyId'], 'a joined event has the fields of its first delta, in their order');

  /* What a page draws from a list of events. */
  const drawn = (list) => {
    let s = VM.reduce(VM.initialState(), { type: 'ui.agent', engine: 'claude' });
    s = VM.reduceAll(list, s, at(20));
    return VM.toView(s).items.map((it) => ({ kind: it.kind, text: it.text, at: it.at, phase: it.phase, replyId: it.replyId }));
  };
  const want = drawn(events);
  eq(want.filter((it) => it.kind === 'text' || it.kind === 'reasoning').length, 5, 'the page draws the five runs as five rows');
  eq(drawn(all), want, 'what the page draws from all() is what it draws from the events one by one');
  /* A window that saw events up to number n and is given since(n). */
  const bad = [];
  for (let n = 0; n <= events.length; n++) {
    const tail = ring.since(n);
    const got = drawn([...events.slice(0, n), ...tail.map((x) => x.ev)]);
    if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(n);
    if (tail.length && tail[tail.length - 1].seq !== events.length) bad.push(`${n}: last seq ${tail[tail.length - 1].seq}`);
  }
  eq(bad, [], 'from any number, the events seen and since() draw what the events one by one draw, up to the last number');
  eq(ring.since(4), [
    { seq: 5, ev: { type: 'reasoning', delta: 'them.', at: at(1), replyId: 'm1' } },
    ...ring.since(5),
  ], 'since() inside a run gives the rest of its text, with the time of its first delta');

  /* Deltas of other shapes stay apart. */
  const others = [
    { type: 'text', delta: 'a', at: at(1) },
    { type: 'text', delta: 'b' },
    { type: 'text', delta: 'c', at: at(3), replyId: 'm' },
    { type: 'reasoning', delta: 'd', at: at(4), replyId: 'm' },
    { type: 'reasoning', delta: '', at: at(5), replyId: 'm', durationMs: 900 },
    { type: 'text', delta: 'e', at: at(6), replyId: 'm' },
    { type: 'text', delta: 'f', at: at(7), replyId: 'm' },
  ];
  const r2 = createRing();
  for (const ev of others) r2.push(ev);
  eq(r2.all().map((e) => [e.delta, e.at]), [['ab', at(1)], ['c', at(3)], ['d', at(4)], ['', at(5)], ['ef', at(6)]],
    'a delta without a time joins the run; one with a field the first has not, or without one it has, starts another entry, as does one with its duration');
  const sizes = others.map((e) => JSON.stringify(e).length);
  sizes[1] = 'b'.length;
  sizes[6] = 'f'.length;
  eq(r2.bytes, sizes.reduce((n, x) => n + x, 0), 'an entry counts the size of its first event, and a delta that joins it its text');
};
