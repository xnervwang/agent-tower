// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation with sub-agents, for the checks of opening a sub-agent's conversation (src/engines/codex/
 * subagent-open.js), answered as Codex 0.177.4 answers: a multi-agent v2 sub-agent (one Codex gave an agent path) is
 * not resumed until this app-server has resumed the conversation that started it, while thread/read and
 * thread/turns/list read it either way; a sub-agent of the earlier kind (no agent path) resumes on its own. A turn
 * "run-child" in the parent makes the v2 sub-agent run a turn, reported under the sub-agent's own thread.
 */
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');
const PARENT = '01a2aaaa-0000-7000-8000-000000000001';
const CHILD = '01a2aaaa-0000-7000-8000-000000000002';
const EARLIER = '01a2aaaa-0000-7000-8000-000000000003';
/* The first message of the conversation that started the sub-agents, longer than the title Codex's page makes of it. */
const FIRST = 'Spawn a sub-agent to verify the October totals, then wait for it to say whether they add up.';
const UNLOADED = 'cannot resume an unloaded multi-agent v2 sub-agent through its parent; resume the parent first, or use thread/read to inspect it';
const ASKING = Object.freeze({ approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });

let parentLoaded = false;
const loaded = new Set();

const spawn = (agentPath) => ({ subAgent: { thread_spawn: { parent_thread_id: PARENT, depth: 1, agent_path: agentPath, agent_nickname: 'Laplace', agent_role: null } } });
const status = (id) => ({ type: loaded.has(id) ? 'idle' : 'notLoaded' });
function threadOf(fake, id) {
  if (id === PARENT) return { ...fake.thread(PARENT, '/w'), name: 'Parent with a sub-agent', preview: FIRST, source: 'vscode', status: status(id) };
  const path = id === CHILD ? '/root/verify_totals' : null;
  return { ...fake.thread(id, '/w'), name: null, preview: '', forkedFromId: PARENT, parentThreadId: PARENT, source: spawn(path), canAcceptDirectInput: null,
    threadSource: 'subagent', agentNickname: 'Laplace', status: status(id) };
}
const TURNS = [{ id: 'ct1', status: 'completed', startedAt: 1797000010, completedAt: 1797000011, error: null, items: [
  { type: 'userMessage', id: 'cu1', content: [{ type: 'text', text: 'Check that the October totals add up.', text_elements: [] }] },
  { type: 'agentMessage', id: 'ca1', text: 'Totals verified: 46 rows.' },
] }];
const turnsOf = (id) => (id === CHILD || id === EARLIER ? TURNS : []);

function resumed(fake, id) {
  loaded.add(id);
  fake.reply({ thread: { ...threadOf(fake, id), turns: [] }, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...ASKING });
}

function runChild(fake, threadId, turnId) {
  const n = (tid, method, params) => fake.send({ method, params: { threadId: tid, ...params } });
  n(threadId, 'turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  n(CHILD, 'turn/started', { turn: { id: 'ct2', items: [], status: 'inProgress', error: null } });
  n(CHILD, 'item/completed', { turnId: 'ct2', item: { type: 'agentMessage', id: 'ca2', text: 'Checking November too.' }, completedAtMs: Date.now() });
  n(CHILD, 'turn/completed', { turn: { id: 'ct2', items: [], status: 'completed', error: null } });
  n(threadId, 'item/completed', { turnId, item: { type: 'agentMessage', id: 'pa2', text: 'Asked it again.' }, completedAtMs: Date.now() });
  n(threadId, 'turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (![PARENT, CHILD, EARLIER].includes(id)) return false;
  if (method === 'thread/resume') {
    if (id === PARENT) parentLoaded = true;
    if (id === CHILD && !parentLoaded) { fake.fail(UNLOADED); return true; }
    resumed(fake, id);
    return true;
  }
  if (method === 'thread/read') {
    fake.reply({ thread: { ...threadOf(fake, id), turns: params.includeTurns ? turnsOf(id) : [] } });
    return true;
  }
  if (method === 'thread/turns/list') {
    fake.reply({ data: turnsOf(id), nextCursor: null, backwardsCursor: null });
    return true;
  }
  if (method === 'turn/start' && id === PARENT) {
    const text = ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
    if (text !== 'run-child') return false;
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => runChild(fake, id, turnId));
    return true;
  }
  return false;
}

module.exports = { handle, PARENT, CHILD, EARLIER, UNLOADED, FIRST };
