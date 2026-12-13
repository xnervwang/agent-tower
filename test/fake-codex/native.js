// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for src/engines/codex/native.js (test/parts/96p-codex-native.js), loaded through
 * FAKE_CODEX_EXTRA.
 *
 *   turn/start "goal"   a turn with an item of a type the engine does not know, then, once it has ended, a turn Codex
 *                       starts on its own as it does for an active goal: no user message, a reply, its end
 */

function goalTurns(threadId, turnId, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  n('item/started', { turnId, item: { type: 'worktreeInit', id: 'wt1', message: 'Preparing a worktree' }, startedAtMs: Date.now() });
  n('item/completed', { turnId, item: { type: 'worktreeInit', id: 'wt1', message: 'Preparing a worktree' }, completedAtMs: Date.now() });
  n('item/completed', { turnId, item: { type: 'agentMessage', id: 'g1', text: 'Goal set.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  const next = `${turnId}-next`;
  n('turn/started', { turn: { id: next, items: [], status: 'inProgress', error: null } });
  n('item/completed', { turnId: next, item: { type: 'agentMessage', id: 'g2', text: 'Kept going.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: next, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  if (method === 'turn/start' && ((params.input || []).find((c) => c.type === 'text') || {}).text === 'goal') {
    const turnId = `goal-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => goalTurns(params.threadId, turnId, fake));
    return true;
  }
  return false;
}

module.exports = { handle };
