// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of what a running command prints
 * use (test/parts/96lo-codex-live-output.js): a turn whose command runs until the check ends it, and what it prints as
 * it runs, each piece an item/commandExecution/outputDelta as Codex sends it.
 *
 * The text of the message that starts a turn:
 *   "run"   starts a command and stays in progress, the command running, until turn/interrupt or test/endTurn; once
 *           the turn is stopped the command runs on, as Codex leaves it: a command of its unified exec, the kind Codex
 *           keeps past its turn
 * Requests the checks send to drive it, each answered after what it sends:
 *   test/print { threadId, itemId, deltas }    the command prints each of `deltas`, one outputDelta each
 *   test/finish { threadId, itemId, output }   the command exits with `output` as all it printed
 *   test/endTurn { threadId }                  the turn ends
 * and Codex's own thread/backgroundTerminals/list, which lists the commands still running.
 */
/* Thread id -> { turnId } of the turn running there. */
const turns = new Map();
/* Item id -> { threadId, turnId, item } of each command still running. */
const commands = new Map();
let n = 0;

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'run') return false;
    const turnId = `turn-live-${++n}`;
    const threadId = p.threadId;
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const script = 'for i in 1 2 3; do echo tick $i; sleep 1; done';
      const item = { type: 'commandExecution', id: `exec-live-${n}`, command: `/bin/bash -lc '${script}'`, cwd: '/w', processId: String(5100 + n), source: 'unifiedExecStartup',
        status: 'inProgress', commandActions: [{ type: 'unknown', command: script }], aggregatedOutput: null, exitCode: null, durationMs: null,
        startedAtMs: 1797000001000 + n * 1000, completedAtMs: null };
      turns.set(threadId, { turnId });
      commands.set(item.id, { threadId, turnId, item });
      fake.send({ method: 'turn/started', params: { threadId, turnId, turn: { id: turnId, items: [], status: 'inProgress', error: null } } });
      fake.send({ method: 'item/started', params: { threadId, turnId, item, startedAtMs: item.startedAtMs } });
    });
    return true;
  }
  if (method === 'turn/interrupt') {
    const t = turns.get(p.threadId);
    if (!t || t.turnId !== p.turnId) return false;
    turns.delete(p.threadId);
    reply({});
    fake.send({ method: 'turn/completed', params: { threadId: p.threadId, turn: { id: p.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'test/print') {
    const entry = commands.get(p.itemId);
    const deltas = Array.isArray(p.deltas) ? p.deltas : [];
    for (const delta of deltas) {
      fake.send({ method: 'item/commandExecution/outputDelta', params: { threadId: p.threadId, turnId: entry ? entry.turnId : 'turn-none', itemId: p.itemId, delta } });
    }
    reply({ sent: deltas.length });
    return true;
  }
  if (method === 'test/finish') {
    const entry = commands.get(p.itemId);
    if (entry) {
      commands.delete(p.itemId);
      const { threadId, turnId, item } = entry;
      fake.send({ method: 'item/completed', params: { threadId, turnId, completedAtMs: item.startedAtMs + 3000,
        item: { ...item, status: 'completed', exitCode: 0, aggregatedOutput: String(p.output || ''), durationMs: 3000, completedAtMs: item.startedAtMs + 3000 } } });
    }
    reply({ found: !!entry });
    return true;
  }
  if (method === 'test/endTurn') {
    const t = turns.get(p.threadId);
    if (t) {
      turns.delete(p.threadId);
      fake.send({ method: 'turn/completed', params: { threadId: p.threadId, turn: { id: t.turnId, items: [], status: 'completed', error: null } } });
    }
    reply({ ended: !!t });
    return true;
  }
  if (method === 'thread/backgroundTerminals/list') {
    reply({ data: [...commands.values()].filter((e) => e.threadId === p.threadId)
      .map((e) => ({ itemId: e.item.id, processId: e.item.processId, command: e.item.commandActions[0].command, cwd: '/w', osPid: null, cpuPercent: null, rssKb: null })), nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle };
