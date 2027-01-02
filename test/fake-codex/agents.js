// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of a conversation's sub-agents use
 * (src/engines/codex/subagents.js), reported as Codex 0.177.4 reports a multi-agent v2 sub-agent: the spawning call, the
 * sub-agent's thread/started and its activity come in the parent's turn, which ends while the sub-agent still works; the
 * sub-agent's status changes come as thread/status/changed of its own thread, and its end as an item of the parent's
 * turn that has already ended.
 *
 * The text of the message that starts a turn:
 *   "spawn"    spawns the sub-agent Boyle (/root/verify_totals) and ends the turn while it works
 *   "spawn v1" spawns the sub-agent Hume, of the earlier kind with no agent path, and ends the turn while it works
 * A thread started in the folder /fresh has no preview yet, as Codex starts one.
 * Requests the checks send to drive it:
 *   test/childWaits { threadId }   the parent's sub-agent waits for an approval
 *   test/childDone { threadId }    it finishes: idle, and its completed activity in the parent's ended turn
 *   test/childAsks { threadId }    it asks to run `sleep 40`, as a request of its own thread
 * and thread/list for ancestorThreadId <parent>, which gives the sub-agent with its status now.
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const kids = new Map();

const spawn = (parent, v1 = false) => ({ subAgent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_path: v1 ? null : '/root/verify_totals',
  agent_nickname: v1 ? 'Hume' : 'Boyle', agent_role: null } } });
const nickOf = (k) => (k.v1 ? 'Hume' : 'Boyle');

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'thread/start' && p.cwd === '/fresh') {
    const t = { ...fake.thread(fake.uuid(), '/fresh'), preview: '' };
    fake.threads.set(t.id, t);
    reply({ thread: t, model: p.model || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
    return true;
  }
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'spawn' && text !== 'spawn v1') return false;
    const v1 = text === 'spawn v1';
    const threadId = p.threadId;
    const turnId = `turn-spawn-${fake.uuid()}`;
    const child = fake.uuid();
    kids.set(threadId, { id: child, turnId, v1, status: { type: 'active', activeFlags: [] }, updatedAt: 1797000200 });
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
      const call = { type: 'collabAgentToolCall', id: 'collab-1', tool: 'spawnAgent', status: 'inProgress', senderThreadId: threadId, receiverThreadIds: [child],
        prompt: v1 ? 'Sleep for 40 seconds, then say done.' : 'Check that the October totals add up.', model: null, reasoningEffort: null, agentsStates: {} };
      s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      s('item/started', { item: call });
      fake.send({ method: 'thread/started', params: { thread: { ...fake.thread(child, '/w'), name: null, preview: '', parentThreadId: threadId, source: spawn(threadId, v1),
        agentNickname: v1 ? 'Hume' : 'Boyle', status: { type: 'active', activeFlags: [] } } } });
      s('item/completed', { item: { ...call, status: 'completed', agentsStates: { [child]: { status: 'running', message: null } } } });
      if (!v1) s('item/completed', { item: { type: 'subAgentActivity', id: 'act-1', kind: 'started', agentThreadId: child, agentPath: '/root/verify_totals', model: null, reasoningEffort: null } });
      s('item/completed', { item: { type: 'agentMessage', id: 'm-spawn', text: 'A sub-agent is checking the totals.' } });
      s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'test/childAsks') {
    const k = kids.get(p.threadId);
    if (!k) { fake.fail(`no sub-agent of ${p.threadId}`); return true; }
    reply({});
    setImmediate(() => {
      k.status = { type: 'active', activeFlags: ['waitingOnApproval'] };
      fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: k.status } });
      fake.ask('item/commandExecution/requestApproval', { threadId: k.id, turnId: `turn-child-${k.id}`, itemId: 'kc1', startedAtMs: 1797000250000,
        command: 'sleep 40', cwd: '/w', reason: null }).then(() => {}, () => {});
    });
    return true;
  }
  if (method === 'test/childWaits' || method === 'test/childDone') {
    const k = kids.get(p.threadId);
    if (!k) { fake.fail(`no sub-agent of ${p.threadId}`); return true; }
    reply({});
    if (method === 'test/childWaits') {
      k.status = { type: 'active', activeFlags: ['waitingOnApproval'] };
      fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: k.status } });
    } else {
      k.status = { type: 'idle' };
      k.updatedAt = 1797000300;
      fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: k.status } });
      fake.send({ method: 'item/completed', params: { threadId: p.threadId, turnId: k.turnId, completedAtMs: 1797000300000,
        item: { type: 'subAgentActivity', id: 'act-2', kind: 'completed', agentThreadId: k.id, agentPath: '/root/verify_totals', model: null, reasoningEffort: null } } });
    }
    return true;
  }
  if (method === 'thread/list' && p.ancestorThreadId && kids.has(p.ancestorThreadId)) {
    const k = kids.get(p.ancestorThreadId);
    reply({ data: [{ ...fake.thread(k.id, '/w'), name: null, preview: '', parentThreadId: p.ancestorThreadId, source: spawn(p.ancestorThreadId, k.v1), agentNickname: nickOf(k),
      status: k.status, createdAt: 1797000150, updatedAt: k.updatedAt }], nextCursor: null });
    return true;
  }
  return false;
}

module.exports = { handle };
