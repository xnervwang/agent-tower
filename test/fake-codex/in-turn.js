// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of the commands a turn runs use
 * (test/parts/96zw-codex-in-turn.js), as Codex 0.177.4 reports them: a command the model runs through unified exec is
 * item/started (source unifiedExecStartup) in its turn and item/completed once the process ends, in the turn or after
 * it. Stopping the turn (turn/interrupt) ends the turn and leaves its commands running, as Codex does.
 *
 * The text of the message that starts a turn:
 *   "in turn"   starts a turn that stays in progress until the check ends it or the user stops it
 * Requests the checks send:
 *   test/turnCommand { threadId, item, source?, processId? }   the turn starts a command: its item/started
 *   test/turnCommandEnd { threadId, item }   the command ends: its item/completed, with the turn it started in
 *   test/turnEnd { threadId }   the turn is over (completed), with what still runs left running
 * and Codex's own thread/backgroundTerminals/list and thread/backgroundTerminals/clean of the unified exec commands
 * that still run.
 */
/* Per thread: its open turn, and its commands that still run, item -> { turn, item }. */
const turns = new Map();
const running = new Map();
let n = 0;

const commandItem = (item, source, processId, status = 'inProgress') => ({ type: 'commandExecution', id: item, command: `/bin/bash -lc "sleep 60 # ${item}"`, cwd: '/w',
  processId: processId || null, source, status, commandActions: [], aggregatedOutput: status === 'inProgress' ? null : '', exitCode: status === 'inProgress' ? null : 0,
  durationMs: null });

function end(fake, threadId, item, status = 'completed') {
  const all = running.get(threadId);
  const c = all && all.get(item);
  if (!c) return false;
  all.delete(item);
  fake.send({ method: 'item/completed', params: { threadId, turnId: c.turn, completedAtMs: 1797000500000, item: commandItem(item, c.source, c.processId, status) } });
  return true;
}

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'in turn') return false;
    const turnId = `turn-in-${++n}`;
    turns.set(p.threadId, turnId);
    if (!running.has(p.threadId)) running.set(p.threadId, new Map());
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => fake.send({ method: 'turn/started', params: { threadId: p.threadId, turn: { id: turnId, items: [], status: 'inProgress', error: null } } }));
    return true;
  }
  if (method === 'test/turnCommand') {
    const turnId = turns.get(p.threadId);
    reply({ ok: !!turnId });
    if (!turnId) return true;
    const source = p.source || 'unifiedExecStartup';
    running.get(p.threadId).set(String(p.item), { turn: turnId, source, processId: p.processId || '' });
    fake.send({ method: 'item/started', params: { threadId: p.threadId, turnId, startedAtMs: 1797000400000, item: commandItem(String(p.item), source, p.processId) } });
    return true;
  }
  if (method === 'test/turnCommandEnd') {
    reply({ ok: end(fake, p.threadId, String(p.item)) });
    return true;
  }
  if (method === 'test/turnEnd' || (method === 'turn/interrupt' && turns.get(p.threadId) === p.turnId)) {
    const turnId = turns.get(p.threadId);
    turns.delete(p.threadId);
    reply(method === 'turn/interrupt' ? {} : { ok: !!turnId });
    if (turnId) fake.send({ method: 'turn/completed', params: { threadId: p.threadId, turn: { id: turnId, items: [], status: method === 'turn/interrupt' ? 'interrupted' : 'completed', error: null } } });
    return true;
  }
  if (method === 'thread/backgroundTerminals/list' && running.has(p.threadId)) {
    reply({ data: [...running.get(p.threadId)].filter(([, c]) => c.source === 'unifiedExecStartup')
      .map(([item, c]) => ({ itemId: item, processId: c.processId, command: `sleep 60 # ${item}`, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null })), nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/clean' && running.has(p.threadId)) {
    reply({});
    for (const [item, c] of [...running.get(p.threadId)]) if (c.source === 'unifiedExecStartup') end(fake, p.threadId, item, 'failed');
    return true;
  }
  return false;
}

module.exports = { handle };
