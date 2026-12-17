// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that test/parts/96zp-cxbgstop-subagent-ask.js
 * and test/parts/96zp-cxbgstop2-subagent-ask-in-turn.js use: a sub-agent that asks to run a command, after the turn of
 * the parent that started it is over or while it runs, as Codex 0.177 reports a multi-agent v2 sub-agent whose command
 * needs approval, and its stop.
 *
 * The text of the message that starts a turn:
 *   "bgask spawn"    spawns the sub-agent Hume (/root/sleep_task) and ends the turn while it works
 *   "bgask inturn"   spawns it the same way; the sub-agent asks as test/bgAsk has it ask while the turn runs, and then
 *                    the turn ends, its request still waiting
 * Requests the checks send to drive it:
 *   test/bgAsk { threadId }   the parent's sub-agent asks, from its own thread and turn, to run `sleep 40`; once
 *                             approved its command runs until the sub-agent is stopped
 *   test/bgLog                { answers, stops }: the answers its request got, and the stops it got in order
 *                             ({ clean: threadId }, { interrupt: threadId, turnId })
 * and, for that sub-agent: thread/list for ancestorThreadId <parent>, which gives it with its status now;
 * thread/turns/list, which gives its turn; thread/backgroundTerminals/clean, which stops its command; turn/interrupt,
 * which ends its turn interrupted and leaves it idle.
 */
const kids = new Map();
const answers = [];
const stops = [];

const spawn = (parent) => ({ subAgent: { thread_spawn: { parent_thread_id: parent, depth: 1, agent_path: '/root/sleep_task', agent_nickname: 'Hume', agent_role: null } } });
const kidOf = (threadId) => [...kids.values()].find((k) => k.id === threadId) || null;

/* Sub-agent `k` asks, from its own thread and turn, to run `sleep 40`; once approved its command runs until it is
   stopped. */
function ask(k, fake) {
  k.status = { type: 'active', activeFlags: ['waitingOnApproval'] };
  fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: k.status } });
  fake.ask('item/commandExecution/requestApproval', { threadId: k.id, turnId: k.childTurn, itemId: 'cmd-sleep', startedAtMs: Date.now(),
    command: 'sleep 40', cwd: '/w', reason: 'Sleep for 40 seconds' }).then((r) => {
    answers.push(r && r.decision);
    if (k.turnStatus !== 'inProgress') return;
    k.status = { type: 'active', activeFlags: [] };
    fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: k.status } });
  });
}

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'turn/start') {
    const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'bgask spawn' && text !== 'bgask inturn') return false;
    const threadId = p.threadId;
    const turnId = `turn-bgask-${fake.uuid()}`;
    const child = fake.uuid();
    kids.set(threadId, { id: child, parent: threadId, turnId, childTurn: `turn-child-${fake.uuid()}`, turnStatus: 'inProgress',
      status: { type: 'active', activeFlags: [] }, updatedAt: 1797000200 });
    reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
      const call = { type: 'collabAgentToolCall', id: 'collab-bg', tool: 'spawnAgent', status: 'inProgress', senderThreadId: threadId, receiverThreadIds: [child],
        prompt: 'Sleep for 40 seconds, then say done.', model: null, reasoningEffort: null, agentsStates: {} };
      s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      s('item/started', { item: call });
      fake.send({ method: 'thread/started', params: { thread: { ...fake.thread(child, '/w'), name: null, preview: '', parentThreadId: threadId, source: spawn(threadId),
        agentNickname: 'Hume', status: { type: 'active', activeFlags: [] } } } });
      s('item/completed', { item: { ...call, status: 'completed', agentsStates: { [child]: { status: 'running', message: null } } } });
      s('item/completed', { item: { type: 'subAgentActivity', id: 'act-bg', kind: 'started', agentThreadId: child, agentPath: '/root/sleep_task', model: null, reasoningEffort: null } });
      if (text === 'bgask inturn') ask(kids.get(threadId), fake);
      s('item/completed', { item: { type: 'agentMessage', id: 'm-bgask', text: 'A sub-agent is sleeping.' } });
      s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'test/bgAsk') {
    const k = kids.get(p.threadId);
    if (!k) { fake.fail(`no sub-agent of ${p.threadId}`); return true; }
    reply({});
    ask(k, fake);
    return true;
  }
  if (method === 'test/bgLog') { reply({ answers: answers.slice(), stops: stops.slice() }); return true; }
  if (method === 'thread/list' && p.ancestorThreadId && kids.has(p.ancestorThreadId)) {
    const k = kids.get(p.ancestorThreadId);
    reply({ data: [{ ...fake.thread(k.id, '/w'), name: null, preview: '', parentThreadId: p.ancestorThreadId, source: spawn(p.ancestorThreadId), agentNickname: 'Hume',
      status: k.status, createdAt: 1797000150, updatedAt: k.updatedAt }], nextCursor: null });
    return true;
  }
  const k = kidOf(String(p.threadId || ''));
  if (!k) return false;
  if (method === 'thread/turns/list') {
    reply({ data: [{ id: k.childTurn, items: [], status: k.turnStatus, error: null }], nextCursor: null });
    return true;
  }
  if (method === 'thread/backgroundTerminals/clean') {
    stops.push({ clean: k.id });
    reply({});
    return true;
  }
  if (method === 'turn/interrupt') {
    stops.push({ interrupt: k.id, turnId: p.turnId });
    reply({});
    if (p.turnId !== k.childTurn || k.turnStatus !== 'inProgress') return true;
    k.turnStatus = 'interrupted';
    k.status = { type: 'idle' };
    k.updatedAt = 1797000300;
    setImmediate(() => {
      fake.send({ method: 'turn/completed', params: { threadId: k.id, turn: { id: k.childTurn, items: [], status: 'interrupted', error: null } } });
      fake.send({ method: 'thread/status/changed', params: { threadId: k.id, status: k.status } });
    });
    return true;
  }
  return false;
}

module.exports = { handle };
