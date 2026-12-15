// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What test/parts/98o-codex-supervisor-no-window.js needs of the stand-in app-server (test/fake-codex-app-server.js),
 * loaded through FAKE_CODEX_EXTRA: a turn whose message is "call <JSON>", the JSON { tool, arguments }, reports one call
 * of that tool on the work plan plugin's MCP server (work_plan), as Codex reports a supervisor's supervise_* call, then
 * a reply, and completes.
 */
const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';

function handle(method, params, fake) {
  const text = method === 'turn/start' ? textOf(params) : '';
  if (!text.startsWith('call ')) return false;
  const { tool, arguments: args } = JSON.parse(text.slice(5));
  const threadId = params.threadId;
  const turnId = `call-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  setImmediate(() => {
    const n = (m, p) => fake.send({ method: m, params: { threadId, turnId, ...p } });
    const call = { type: 'mcpToolCall', id: `mc-${turnId}`, server: 'work_plan', tool, arguments: args, status: 'inProgress', pluginId: null, result: null };
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('item/started', { item: call, startedAtMs: Date.now() });
    n('item/completed', { item: { ...call, status: 'completed', result: { content: [{ type: 'text', text: 'done' }] } }, completedAtMs: Date.now() });
    n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Called it.' }, completedAtMs: Date.now() });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  });
  return true;
}

module.exports = { handle };
