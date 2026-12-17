// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn that runs until the check ends it, for the checks of the window's channels changing under open Codex
 * conversations (src/engines/codex/index.js channelsChanged), with test/fake-codex/channel-move.js for Codex's writer
 * lock:
 *
 * - turn/start of a message that begins with "hold" starts a turn that stays in progress;
 * - fake/finish { threadId } completes that thread's held turn as Codex completes one, with a reply of the words
 *   "Finished.", and answers { finished } with how many it completed.
 */
let made = 0;
const held = new Map();

function handle(method, params, fake) {
  if (method === 'turn/start') {
    const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
    if (!text.startsWith('hold')) return false;
    const turnId = `held-${process.pid}-${++made}`;
    held.set(String(params.threadId), turnId);
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => fake.send({ method: 'turn/started', params: { threadId: params.threadId, turnId, turn: { id: turnId, items: [], status: 'inProgress', error: null } } }));
    return true;
  }
  if (method === 'fake/finish') {
    const id = String((params && params.threadId) || '');
    const turnId = held.get(id);
    if (!turnId) { fake.reply({ finished: 0 }); return true; }
    held.delete(id);
    fake.reply({ finished: 1 });
    const n = (m, p) => fake.send({ method: m, params: { threadId: id, turnId, ...p } });
    n('item/started', { item: { type: 'agentMessage', id: `m-${turnId}`, text: '' }, startedAtMs: Date.now() });
    n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Finished.' }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    return true;
  }
  return false;
}

module.exports = { handle };
