// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96u-codex-thread.js, loaded through FAKE_CODEX_EXTRA before
 * test/fake-codex/conv.js, whose threads and turns it leaves to that one:
 *
 *   thread/memoryMode/set         answered, and written to the request log like every request
 *   turn/start with no input      a turn with no user message item, as Codex 0.177 runs one, that answers and completes
 *   turn/start "overloaded"       a turn that fails as Codex's model was overloaded (serverOverloaded)
 *   turn/start "over quota"       a turn that fails with an `other` error about the usage quota
 *   turn/start "settings"         Codex suggesting settings for the task (codex_settings), whose answer the reply gives
 *   fake/failHistory              from then on, reading a thread's turns fails, as when Codex's records cannot be read
 *   thread/list ancestorThreadId  with FAKE_THREAD_CHILD "<parent>:<child>:<nickname>[:active]", that sub-agent
 *   thread/delete                 answered for any thread
 *   thread/resume, thread/unarchive   with FAKE_THREAD_ARCHIVED <id>: resume refuses it as archived, unarchive refuses it
 */
let failHistory = false;
const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
const [kidParent, kidId, kidName, kidActive] = (process.env.FAKE_THREAD_CHILD || '').split(':');
const archived = process.env.FAKE_THREAD_ARCHIVED || '';

const SETTINGS = {
  serverName: 'codex_settings', mode: 'form',
  message: 'Update my settings?\n\nReasoning effort · medium → high\nSubagent limit · 4 → 6',
  requestedSchema: { type: 'object', required: ['scope', 'reasoning_effort', 'max_concurrent_subagents'], properties: {
    scope: { type: 'string', oneOf: [{ const: 'now', title: 'Now' }, { const: 'save', title: 'Save' }, { const: 'no', title: 'No' }] },
    reasoning_effort: { type: 'string', title: 'Reasoning effort', enum: ['low', 'medium', 'high'], default: 'high' },
    max_concurrent_subagents: { type: 'integer', title: 'Subagent limit', default: 6, minimum: 2 } } },
  _meta: null,
};

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'overloaded' || text === 'over quota') {
    const error = text === 'overloaded' ? { message: 'The model is overloaded.', codexErrorInfo: 'serverOverloaded', additionalDetails: null }
      : { message: 'The model is temporarily unavailable: usage quota reached.', codexErrorInfo: 'other', additionalDetails: null };
    n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error } });
    return;
  }
  const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, ...SETTINGS });
  n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: `The settings were ${JSON.stringify(r)}.` }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  const id = String((params && params.threadId) || '');
  if (method === 'thread/memoryMode/set') { fake.reply({}); return true; }
  if (method === 'fake/failHistory') { failHistory = true; fake.reply({}); return true; }
  if (failHistory && (method === 'thread/turns/list' || (method === 'thread/read' && params.includeTurns))) { fake.fail('the state database is locked'); return true; }
  /* A turn with no input, as Codex 0.177 runs one, has no user message item. */
  if (method === 'turn/start' && !(params.input || []).length) {
    const turnId = `turn-e${fake.uuid().slice(-6)}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => {
      const n = (m, p) => fake.send({ method: m, params: { threadId: id, turnId, ...p } });
      n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
      n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Picked up where it stopped.' }, completedAtMs: Date.now() });
      n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
    });
    return true;
  }
  if (method === 'turn/start' && ['overloaded', 'over quota', 'settings'].includes(textOf(params))) {
    const turnId = `turn-t${fake.uuid().slice(-6)}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(id, turnId, textOf(params), fake); });
    return true;
  }
  if (method === 'thread/list' && params.ancestorThreadId) {
    const data = kidParent && params.ancestorThreadId === kidParent
      ? [{ ...fake.thread(kidId, '/w'), agentNickname: kidName, parentThreadId: kidParent, status: { type: kidActive ? 'active' : 'idle' } }] : [];
    fake.reply({ data, nextCursor: null });
    return true;
  }
  if (method === 'thread/delete') { fake.reply({}); return true; }
  if (archived && id === archived) {
    if (method === 'thread/resume') { fake.fail(`session ${id} is archived. Run \`codex unarchive ${id}\` to unarchive it first.`); return true; }
    if (method === 'thread/unarchive') { fake.fail('the archived rollout could not be moved: permission denied'); return true; }
    if (method === 'thread/read') { fake.reply({ thread: { ...fake.thread(id, '/w'), name: 'Old work' } }); return true; }
  }
  return false;
}

module.exports = { handle };
