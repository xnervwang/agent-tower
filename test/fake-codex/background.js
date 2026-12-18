// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of commands left running use:
 * Codex's unified exec runs a command that outlives its turn, as Codex 0.177 does. The command's item/started comes in
 * its turn, and its item/completed, with the same turnId, only once the process exits, after turn/completed.
 *
 * The text of the message that starts a turn:
 *   "leave"          starts a command and ends the turn while it still runs
 *   "leave twice"    the same with two commands
 *   "leave for <ms>" the same, and the command ends by itself <ms> milliseconds after the turn, as test/endCommand ends it
 * Requests the checks send to drive it:
 *   test/endCommand { threadId, itemId, exitCode }   the command exits: its output, then its item/completed
 *   test/forgetCommand { threadId, itemId }          the command is gone without a word from Codex
 * and Codex's own thread/backgroundTerminals/list and thread/backgroundTerminals/terminate. With
 * FAKE_CODEX_NO_TERMINALS set, those two are unknown methods, as in a Codex without them.
 */
const left = new Map();
let n = 0;

function commandOf(threadId, turnId, cmd) {
  const id = `exec-bg-${++n}`;
  const item = { type: 'commandExecution', id, command: `/bin/bash -lc '${cmd}'`, cwd: '/w', processId: String(4100 + n), source: 'unifiedExecStartup',
    status: 'inProgress', commandActions: [{ type: 'unknown', command: cmd }], aggregatedOutput: null, exitCode: null, durationMs: null,
    startedAtMs: 1797000001000 + n * 1000, completedAtMs: null };
  left.set(id, { threadId, turnId, item, cmd });
  return item;
}

function finish(fake, entry, { exitCode = 0, status = 'completed', output = 'finished\n' } = {}) {
  left.delete(entry.item.id);
  const { threadId, turnId, item } = entry;
  if (output) fake.send({ method: 'item/commandExecution/outputDelta', params: { threadId, turnId, itemId: item.id, delta: output } });
  fake.send({ method: 'item/completed', params: { threadId, turnId, completedAtMs: item.startedAtMs + 20000,
    item: { ...item, status, exitCode, aggregatedOutput: output || null, durationMs: 20000, completedAtMs: item.startedAtMs + 20000 } } });
}

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    const timed = /^leave for (\d+)$/.exec(text);
    if (text !== 'leave' && text !== 'leave twice' && !timed) return false;
    const turnId = `turn-bg-${++n}`;
    const threadId = p.threadId;
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
      s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      for (const cmd of text === 'leave twice' ? ['sleep 20; echo finished', 'sleep 30'] : ['sleep 20; echo finished']) {
        s('item/started', { item: commandOf(threadId, turnId, cmd), startedAtMs: Date.now() });
      }
      s('item/completed', { item: { type: 'agentMessage', id: `m-bg-${n}`, text: 'started' }, completedAtMs: Date.now() });
      s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
      if (timed) {
        const mine = [...left.values()].filter((e) => e.turnId === turnId);
        setTimeout(() => { for (const e of mine) if (left.has(e.item.id)) finish(fake, e); }, Number(timed[1]));
      }
    });
    return true;
  }
  if (method === 'test/endCommand' || method === 'test/forgetCommand') {
    const entry = left.get(p.itemId);
    reply({ found: !!entry });
    if (entry && method === 'test/endCommand') finish(fake, entry, { exitCode: p.exitCode || 0 });
    else if (entry) left.delete(p.itemId);
    return true;
  }
  if (process.env.FAKE_CODEX_NO_TERMINALS && method.startsWith('thread/backgroundTerminals/')) return false;
  if (method === 'thread/backgroundTerminals/list') {
    reply({ data: [...left.values()].filter((e) => e.threadId === p.threadId)
      .map((e) => ({ itemId: e.item.id, processId: e.item.processId, command: e.cmd, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null })), nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/terminate') {
    const entry = [...left.values()].find((e) => e.threadId === p.threadId && e.item.processId === p.processId);
    reply({ terminated: !!entry });
    if (entry) finish(fake, entry, { exitCode: -1, status: 'failed', output: '' });
    return true;
  }
  return false;
}

module.exports = { handle };
