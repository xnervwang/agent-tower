// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for src/engines/codex/page-info.js (test/parts/96i-codex-page.js), loaded through
 * FAKE_CODEX_EXTRA.
 *
 *   thread/compact/start   runs a compaction turn as Codex 0.177 does: turn/started, a contextCompaction item, a token
 *                          count whose last call has no input and the compacted context as its total, turn/completed
 *   thread/read            with FAKE_CODEX_PAGE_ROLLOUT, the thread names that file as its rollout (`path`)
 *   config/read            with FAKE_CODEX_PAGE_LIMIT, config.toml's model_auto_compact_token_limit is that number
 *   turn/start "hook"      a turn in which a Stop hook's prompt keeps Codex going: a hookPrompt item, then a reply
 *   config/read            with FAKE_CODEX_PAGE_APPROVAL, config.toml sets approval_policy to that
 *   effort                 with FAKE_CODEX_PAGE_EFFORT, thread/read gives each thread a reasoningEffort, that effort for
 *                          one it has not been told of and none (null) for one started in /none; thread/settings/update
 *                          keeps the effort it is given, answers {} and sends thread/settings/updated with it, as Codex
 *                          0.177 does to the client that asked
 */

const WINDOW = 400000;
/* The effort thread/settings/update gave each thread. */
const efforts = new Map();

function compaction(threadId, fake) {
  const turnId = `compact-${fake.uuid()}`;
  const itemId = `cc-${turnId}`;
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  n('item/started', { item: { type: 'contextCompaction', id: itemId }, startedAtMs: Date.now() });
  n('thread/tokenUsage/updated', { tokenUsage: {
    total: { totalTokens: 150, inputTokens: 120, cachedInputTokens: 100, cacheWriteInputTokens: 0, outputTokens: 30, reasoningOutputTokens: 5 },
    last: { totalTokens: 60, inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: WINDOW } });
  n('item/completed', { item: { type: 'contextCompaction', id: itemId }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function hookTurn(threadId, turnId, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  n('item/completed', { item: { type: 'agentMessage', id: 'h1', text: 'First go.' }, completedAtMs: Date.now() });
  const hook = { type: 'hookPrompt', id: 'hp1', fragments: [{ hookRunId: 'run-1', text: 'The plan still has open rows.' }, { hookRunId: 'run-1', text: 'Carry on.' }] };
  n('item/started', { item: hook, startedAtMs: Date.now() });
  n('item/completed', { item: hook, completedAtMs: Date.now() });
  n('item/completed', { item: { type: 'agentMessage', id: 'h2', text: 'Carried on.' }, completedAtMs: Date.now() });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  if (method === 'thread/compact/start') {
    fake.reply({});
    setImmediate(() => compaction(params.threadId, fake));
    return true;
  }
  if (method === 'thread/read' && process.env.FAKE_CODEX_PAGE_ROLLOUT) {
    const t = fake.threads.get(params.threadId) || fake.thread(params.threadId, '/w');
    const given = process.env.FAKE_CODEX_PAGE_EFFORT;
    const effort = !given ? {} : { reasoningEffort: efforts.has(t.id) ? efforts.get(t.id) : t.cwd === '/none' ? null : given };
    fake.reply({ thread: { ...t, path: process.env.FAKE_CODEX_PAGE_ROLLOUT, ...effort, ...(params.includeTurns ? {} : { turns: [] }) } });
    return true;
  }
  if (method === 'config/read' && process.env.FAKE_CODEX_PAGE_APPROVAL) {
    fake.reply({ config: { skills: { config: [] }, approval_policy: process.env.FAKE_CODEX_PAGE_APPROVAL } });
    return true;
  }
  if (method === 'thread/settings/update' && process.env.FAKE_CODEX_PAGE_EFFORT) {
    if (typeof params.effort === 'string') efforts.set(params.threadId, params.effort);
    fake.reply({});
    fake.send({ method: 'thread/settings/updated', params: { threadId: params.threadId, threadSettings: { ...(params.model ? { model: params.model } : {}),
      effort: efforts.has(params.threadId) ? efforts.get(params.threadId) : null } } });
    return true;
  }
  if (method === 'config/read' && process.env.FAKE_CODEX_PAGE_LIMIT) {
    fake.reply({ config: { skills: { config: [] }, model_auto_compact_token_limit: Number(process.env.FAKE_CODEX_PAGE_LIMIT), model_auto_compact_token_limit_scope: 'total' } });
    return true;
  }
  if (method === 'turn/start' && ((params.input || []).find((c) => c.type === 'text') || {}).text === 'hook') {
    const turnId = `hook-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => hookTurn(params.threadId, turnId, fake));
    return true;
  }
  return false;
}

module.exports = { handle, WINDOW };
