// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of a sub-agent's end use
 * (test/parts/96zj-codex-subagent-end.js), reported as Codex 0.177.4 reports a multi-agent v2 sub-agent: its spawning
 * call and its started activity come in the parent's turn; its end comes as turn/completed of its own thread, and, when
 * it finished, also as a completed activity of the parent's turn, even once that turn is over. A sub-agent whose turn
 * is interrupted from outside gets no activity in the parent.
 *
 * The text of the message that starts a turn:
 *   "agent end: spawn"   spawns the sub-agent Boyle (/root/verify_totals) and ends the turn while it works
 *   "agent end: hold"    spawns it and stays in progress until turn/interrupt
 * Requests the checks send:
 *   test/childEnd { threadId, status, item }   the sub-agent of thread `threadId` ends: thread/status/changed idle and
 *                                              turn/completed of its thread with `status` ('interrupted',
 *                                              'completed'); with `item`, first a completed activity in the parent's
 *                                              turn that spawned it
 */
const kids = new Map();
const held = new Map();

const spawn = (parent) => ({ subAgent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_path: '/root/verify_totals', agent_nickname: 'Boyle', agent_role: null } } });

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'agent end: spawn' && text !== 'agent end: hold') return false;
    const threadId = p.threadId;
    const turnId = `turn-agent-end-${fake.uuid()}`;
    const child = fake.uuid();
    kids.set(threadId, { id: child, turnId, childTurn: `turn-child-${fake.uuid()}` });
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
      const call = { type: 'collabAgentToolCall', id: `collab-${child}`, tool: 'spawnAgent', status: 'inProgress', senderThreadId: threadId, receiverThreadIds: [child],
        prompt: 'Check that the October totals add up.', model: null, reasoningEffort: null, agentsStates: {} };
      s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      s('item/started', { item: call });
      fake.send({ method: 'thread/started', params: { thread: { ...fake.thread(child, '/w'), name: null, preview: '', parentThreadId: threadId, source: spawn(threadId),
        agentNickname: 'Boyle', status: { type: 'active', activeFlags: [] } } } });
      s('item/completed', { item: { ...call, status: 'completed', agentsStates: { [child]: { status: 'running', message: null } } } });
      s('item/completed', { item: { type: 'subAgentActivity', id: `act-${child}`, kind: 'started', agentThreadId: child, agentPath: '/root/verify_totals', model: null, reasoningEffort: null } });
      if (text === 'agent end: hold') { held.set(turnId, threadId); return; }
      s('item/completed', { item: { type: 'agentMessage', id: `m-${child}`, text: 'A sub-agent is checking the totals.' } });
      s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'turn/interrupt' && held.has(p.turnId)) {
    const threadId = held.get(p.turnId);
    held.delete(p.turnId);
    reply({});
    fake.send({ method: 'turn/completed', params: { threadId, turn: { id: p.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'test/childEnd') {
    const k = kids.get(p.threadId);
    if (!k) { fake.fail(`no sub-agent of ${p.threadId}`); return true; }
    reply({});
    if (p.item) {
      fake.send({ method: 'item/completed', params: { threadId: p.threadId, turnId: k.turnId, item: { type: 'subAgentActivity', id: `subagent-completed-${k.childTurn}`,
        kind: 'completed', agentThreadId: k.id, agentPath: '/root/verify_totals', model: null, reasoningEffort: null } } });
    }
    fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: { type: 'idle' } } });
    fake.send({ method: 'turn/completed', params: { threadId: k.id, turn: { id: k.childTurn, items: [], status: p.status || 'interrupted', error: null } } });
    return true;
  }
  return false;
}

module.exports = { handle };
