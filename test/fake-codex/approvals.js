// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96w-codex-approvals.js, loaded through FAKE_CODEX_EXTRA.
 *
 *   turn/start "mcp-persist"   Codex asking, through an elicitation, to approve the ledger server's delete_rows tool,
 *                              offering to keep the answer for the conversation and always, while that call runs; the
 *                              reply names the answer
 *   turn/start "mcp-ended"     the same, with only an earlier call of the tool, which has ended
 *   turn/start "mcp-form"      the ledger server's own form elicitation, with a field to fill in
 *   turn/start "mcp-url"       the ledger server asking the user to open its sign-in page
 *   turn/start "three"         three command approvals, one after the other; "four", four of them, each after the
 *                              first held, when APPROVALS_GO is set, until the file `<APPROVALS_GO>.<N>` exists or
 *                              HOLD_MS has passed
 *   turn/start "denied"        an automatic review that denies a command as high risk
 *   turn/start "countdown"     the ledger server's form elicitation with a 5 s countdown, which nobody answers
 *   turn/start "limit"         automatic review denying three commands, after which Codex interrupts the turn
 *   turn/start "cyber"         a turn Codex stops for its cyber policy
 *   turn/start "rerouted"      a request routed to another model, with the warning Codex sends with it
 *   thread/approveGuardianDeniedAction   answered, and written to the request log like every request
 */
const fs = require('fs');

const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
const HOLD_MS = 120000;

/* Resolves once `file` exists, deleting it so that the next turn waits for it again, or after HOLD_MS. */
function whenThere(file) {
  return new Promise((resolve) => {
    const end = Date.now() + HOLD_MS;
    const look = () => {
      if (fs.existsSync(file)) { try { fs.unlinkSync(file); } catch (_) { /* gone already */ } resolve(); } else if (Date.now() > end) resolve(); else setTimeout(look, 25);
    };
    look();
  });
}

async function run(threadId, turnId, text, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const reply = (t) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: t }, completedAtMs: Date.now() });
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'mcp-persist' || text === 'mcp-ended') {
    /* The call Codex asks about runs as it asks; "mcp-ended" has only an earlier call of the same tool, already done. */
    const call = { type: 'mcpToolCall', id: text === 'mcp-ended' ? 'mcp-0' : 'mcp-1', server: 'ledger', tool: 'delete_rows', arguments: { count: 2 }, status: 'inProgress' };
    n('item/started', { item: call });
    if (text === 'mcp-ended') n('item/completed', { item: { ...call, status: 'completed', result: { content: [] } } });
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form',
      message: 'Allow the ledger MCP server to run tool "delete_rows"?', requestedSchema: { type: 'object', properties: {} },
      _meta: { codex_approval_kind: 'mcp_tool_call', persist: ['session', 'always'], tool_name: 'delete_rows', tool_title: 'Delete ledger rows',
        tool_annotations: { destructiveHint: true }, tool_params: { count: 2 }, tool_params_display: [{ name: 'count', value: 2, display_name: 'Rows' }] } });
    if (text === 'mcp-persist') n('item/completed', { item: { ...call, status: r && r.action === 'accept' ? 'completed' : 'failed', result: { content: [] } } });
    reply(`The tool call was ${JSON.stringify(r)}.`);
  } else if (text === 'mcp-form') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form', message: 'Which currency?',
      requestedSchema: { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] }, _meta: null });
    reply(`The form was ${JSON.stringify(r)}.`);
  } else if (text === 'mcp-url') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'url', message: 'Sign in to the ledger to continue.',
      url: 'https://ledger.example.com/login', elicitationId: 'login-1', _meta: null });
    reply(`The page was ${JSON.stringify(r)}.`);
  } else if (text === 'countdown') {
    const r = await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form', message: 'Round the totals?',
      requestedSchema: { type: 'object', properties: { rounding: { type: 'string', enum: ['cents', 'whole'] } } }, _meta: { autoResolutionMs: 5000 } });
    reply(`The form was ${JSON.stringify(r)}.`);
  } else if (text === 'limit') {
    for (let i = 1; i <= 3; i++) {
      const action = { type: 'command', source: 'unifiedExec', command: `rm -rf /tmp/${i}`, cwd: '/w' };
      fake.send({ method: 'guardianWarning', params: { threadId, message: 'Automatic approval review denied (risk: high, authorization: low): Not asked for.' } });
      n('item/autoApprovalReview/completed', { startedAtMs: 1, completedAtMs: 2, reviewId: `lim-${i}`, targetItemId: `c${i}`, decisionSource: 'agent',
        review: { status: 'denied', riskLevel: 'high', userAuthorization: 'low', rationale: 'Not asked for.' }, action });
    }
    fake.send({ method: 'guardianWarning', params: { threadId, message: 'Automatic approval review rejected too many approval requests for this turn (3 consecutive, 3 in the last 50 reviews); interrupting the turn.' } });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'interrupted', error: null } });
    return;
  } else if (text === 'cyber') {
    const error = { message: 'This request has been flagged for possible cybersecurity risk.', codexErrorInfo: 'cyberPolicy', additionalDetails: null };
    n('error', { error, willRetry: false });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error } });
    return;
  } else if (text === 'rerouted') {
    n('model/rerouted', { fromModel: 'gpt-test', toModel: 'gpt-safe', reason: 'highRiskCyberActivity' });
    fake.send({ method: 'warning', params: { threadId, message: 'Your account was flagged and this request was routed to gpt-safe as a fallback.' } });
    fake.send({ method: 'warning', params: { threadId, message: 'Another warning.' } });
    reply('Answered.');
  } else if (text === 'three' || text === 'four') {
    /* "four" with APPROVALS_GO asks for each approval after the first once the check creates `<APPROVALS_GO>.<N>`, or
       HOLD_MS later, so that the check sees where the page puts the keyboard's focus after an answer before the next
       request comes. */
    const go = text === 'four' ? process.env.APPROVALS_GO || '' : '';
    const got = [];
    for (let i = 1; i <= (text === 'four' ? 4 : 3); i++) {
      if (i > 1 && go) await whenThere(`${go}.${i}`);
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

const TEXTS = new Set(['mcp-persist', 'mcp-ended', 'mcp-form', 'mcp-url', 'three', 'four', 'denied', 'countdown', 'cyber', 'rerouted', 'limit']);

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
