// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96w-codex-approvals.js, loaded through FAKE_CODEX_EXTRA.
 *
 *   turn/start "mcp-persist"   Codex asking, through an elicitation, to approve the ledger server's delete_rows tool,
 *                              offering to keep the answer for the conversation and always; the reply names the answer
 *   turn/start "mcp-form"      the ledger server's own form elicitation, with a field to fill in
 *   turn/start "three"         three command approvals, one after the other
 *   turn/start "denied"        an automatic review that denies a command as high risk
 *   turn/start "countdown"     the ledger server's form elicitation with a 5 s countdown, which nobody answers
 *   thread/approveGuardianDeniedAction   answered, and written to the request log like every request
 */
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const reply = (t) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: t }, completedAtMs: Date.now() });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'mcp-persist') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form',
      message: 'Allow the ledger MCP server to run tool "delete_rows"?', requestedSchema: { type: 'object', properties: {} },
      _meta: { codex_approval_kind: 'mcp_tool_call', persist: ['session', 'always'], tool_name: 'delete_rows', tool_title: 'Delete ledger rows',
        tool_annotations: { destructiveHint: true }, tool_params: { count: 2 }, tool_params_display: [{ name: 'count', value: 2, display_name: 'Rows' }] } });
    reply(`The tool call was ${JSON.stringify(r)}.`);
  } else if (text === 'mcp-form') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form', message: 'Which currency?',
      requestedSchema: { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] }, _meta: null });
    reply(`The form was ${JSON.stringify(r)}.`);
  } else if (text === 'countdown') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form', message: 'Round the totals?',
      requestedSchema: { type: 'object', properties: { rounding: { type: 'string', enum: ['cents', 'whole'] } } }, _meta: { autoResolutionMs: 5000 } });
    reply(`The form was ${JSON.stringify(r)}.`);
  } else if (text === 'three') {
    const got = [];
    for (let i = 1; i <= 3; i++) {
      const r = await fake.ask('item/commandExecution/requestApproval', { threadId, turnId, itemId: `c${i}`, kind: 'command', startedAtMs: Date.now(), command: `echo ${i}`, cwd: '/w', reason: null });
      got.push(r && r.decision);
    }
    reply(`The commands were ${got.join(', ')}.`);
  } else if (text === 'denied') {
    const action = { type: 'command', source: 'unifiedExec', command: "/bin/bash -lc 'rm -rf /tmp/cache'", cwd: '/w' };
    n('item/autoApprovalReview/started', { startedAtMs: 1, reviewId: 'rv-1', targetItemId: 'call-1', review: { status: 'inProgress', riskLevel: null, userAuthorization: null, rationale: null }, action });
    n('item/autoApprovalReview/completed', { startedAtMs: 1, completedAtMs: 2, reviewId: 'rv-1', targetItemId: 'call-1', decisionSource: 'agent',
      review: { status: 'denied', riskLevel: 'high', userAuthorization: 'low', rationale: 'Deleting files outside the workspace was not asked for.' }, action });
    reply('It was denied.');
  }
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

const TEXTS = new Set(['mcp-persist', 'mcp-form', 'three', 'denied', 'countdown']);

function handle(method, params, fake) {
  if (method === 'turn/start' && TEXTS.has(textOf(params))) {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, textOf(params), fake); });
    return true;
  }
  if (method === 'thread/approveGuardianDeniedAction') { fake.reply({}); return true; }
  return false;
}

module.exports = { handle };
