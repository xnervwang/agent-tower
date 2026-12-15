// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) for the reports sub-agents give back once the
 * turn that spawned them is over (test/parts/96zzm-codex-mapper-data.js): items Codex reports under that turn after
 * its turn/completed, as it reports a sub-agent's end.
 *
 * The text of the message that starts a turn:
 *   "late report: spawn"   spawns two sub-agents, Boyle (/root/verify_totals) and Hubble, and ends the turn while they
 *                          work
 * Requests the checks send:
 *   test/lateItem { threadId, item }   item/completed of `item` under that turn, its sub-agents named child-1 and
 *                                      child-2 in it as "$1" and "$2"
 */
const turns = new Map();

function handle(method, p, fake) {
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'late report: spawn') return false;
    const threadId = p.threadId;
    const turnId = `turn-late-${fake.uuid()}`;
    const kids = [fake.uuid(), fake.uuid()];
    turns.set(threadId, { turnId, kids });
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
      s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      kids.forEach((child, i) => {
        const call = { type: 'collabAgentToolCall', id: `spawn-${i + 1}`, tool: 'spawnAgent', status: 'completed', senderThreadId: threadId, receiverThreadIds: [child],
          prompt: i ? 'Check November' : 'Verify the October totals', model: null, reasoningEffort: null, agentsStates: { [child]: { status: 'running', message: null } } };
        s('item/started', { item: { ...call, status: 'inProgress', agentsStates: {} } });
        s('item/completed', { item: call });
      });
      s('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Two sub-agents are checking.' } });
      s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'test/lateItem') {
    const t = turns.get(p.threadId);
    if (!t) { fake.fail(`no turn of ${p.threadId}`); return true; }
    fake.reply({});
    const item = JSON.parse(JSON.stringify(p.item).split('$1').join(t.kids[0]).split('$2').join(t.kids[1]));
    fake.send({ method: 'item/completed', params: { threadId: p.threadId, turnId: t.turnId, item, completedAtMs: Date.now() } });
    return true;
  }
  return false;
}

module.exports = { handle };
