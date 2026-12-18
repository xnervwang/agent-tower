// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long a Codex turn took reaches the chat page as Codex measured it (Turn.durationMs), live and in a replay, so
 * that its Worked for line says what Codex's own page says: the turn's start and end are whole seconds, and their
 * difference can be a second off. A turn Codex gives no duration for keeps the difference of its start and end.
 */
const path = require('path');

module.exports = async ({ eq, bad, root }) => {
  const mapper = require(path.join(root, 'src', 'engines', 'codex', 'mapper.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const ends = (evs) => evs.filter((e) => e.type === 'turnEnd').map((e) => [e.turnId, e.durationMs]);

  await section('live', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5000, solicited: () => true });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('turn/completed', { threadId: 'th', turn: { id: 't1', status: 'completed', startedAt: 100, completedAt: 227, durationMs: 126840 } });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't2' } });
    m.handle('turn/completed', { threadId: 'th', turn: { id: 't2', status: 'completed' } });
    eq(ends(got), [['t1', 126840], ['t2', undefined]], "a live turn's end carries the time Codex measured, when Codex gives it");
  });

  /* A live reply is timed by when Codex began it, so that the conversation host's record of it, replayed as the tab
     opens again, gives the page the same time as it showed live, not the turn's start. */
  await section('a live reply\'s time', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5000, solicited: () => true });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't3' } });
    m.handle('item/started', { threadId: 'th', turnId: 't3', item: { type: 'agentMessage', id: 'm1', text: '' }, startedAtMs: 1797000086000 });
    m.handle('item/agentMessage/delta', { threadId: 'th', turnId: 't3', itemId: 'm1', delta: 'Checking ' });
    m.handle('item/agentMessage/delta', { threadId: 'th', turnId: 't3', itemId: 'm1', delta: 'the totals.' });
    m.handle('item/completed', { threadId: 'th', turnId: 't3', item: { type: 'agentMessage', id: 'm1', text: 'Checking the totals.' }, completedAtMs: 1797000089000 });
    m.handle('item/started', { threadId: 'th', turnId: 't3', item: { type: 'agentMessage', id: 'm2', text: '' }, startedAtMs: 1797000092000 });
    m.handle('item/completed', { threadId: 'th', turnId: 't3', item: { type: 'agentMessage', id: 'm2', text: 'Done.' }, completedAtMs: 1797000095000 });
    eq(got.filter((e) => e.type === 'text').map((e) => [e.delta, e.at]), [['Checking ', 1797000086000], ['the totals.', 1797000086000], ['Done.', 1797000092000]],
      'each piece of a streamed reply, and a reply that comes whole, carries the time Codex began it');
    const s = vm.reduceAll(got, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    eq(s.items.filter((it) => it.kind === 'text').map((it) => [it.text, it.at]), [['Checking the totals.', 1797000086000], ['Done.', 1797000092000]],
      'which is the time the page gives each reply, a row of its own, whenever the events reach it');
  });

  await section('replay', async () => {
    const replay = mapper.historyEvents({ id: 'th', turns: [
      { id: 'ta', status: 'completed', startedAt: 1000, completedAt: 1127, durationMs: 126840, items: [{ type: 'agentMessage', id: 'a1', text: 'Done.' }] },
      { id: 'tb', status: 'completed', startedAt: 1200, completedAt: 1203, items: [{ type: 'agentMessage', id: 'a2', text: 'Done again.' }] },
    ] });
    eq(ends(replay), [['ta', 126840], ['tb', undefined]], "a replayed turn's end carries the time Codex measured, when Codex gives it");
    const s = vm.reduceAll(replay, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1);
    const figures = s.items.filter((it) => it.kind === 'figures').map((f) => f.durationMs);
    eq(figures, [126840, 3000], "the turn's figures take Codex's time, else its end less its start");
  });
};
