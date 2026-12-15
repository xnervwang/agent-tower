// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96zzd-codex-fix-approve.js, loaded through FAKE_CODEX_EXTRA. Each
 * turn that asks something replies with the JSON of the answer it got, so a check reads exactly what Codex was sent.
 *
 *   turn/start "net-rules"     a network approval that lists its decisions and proposes two rules for two hosts, one
 *                              to allow and one to deny
 *   turn/start "net-socks"     a network approval for a host reached over socks5
 *   turn/start "run-listed"    a command approval that lists accept, acceptForSession and cancel
 *   turn/start "run-newline"   a command approval proposing a rule whose prefix runs over two lines
 *   turn/start "perm-paths"    a permissions request for folders to read and to write
 *   turn/start "mcp-connector" Codex asking to approve a connector's tool, as high risk, with its parameters
 *   turn/start "mcp-unnamed"   Codex asking to approve an MCP tool's call without naming the server
 *   turn/start "url"           an MCP server asking the user to open a page
 *   turn/start "ask-blocking"  an input request the user has to answer (isBlocking), which stays until interrupted
 *   turn/start "ask-free"      an input request Codex answers by itself after a while (not isBlocking)
 *   turn/start "form"          an MCP server's own form
 *   turn/start "denials"       automatic review denying twelve commands, one after the other
 *   turn/start "bio-code"      a turn Codex stops with an error whose message carries the bio_policy code
 *   turn/start "bio-words"     a turn Codex stops with an error whose message begins as Codex's biology refusal does
 *   turn/start "figures"       a turn with two reviewed commands, a reply citing a memory, a skill picked in the
 *                              message and another one read by a command
 *   turn/start "three"         three command approvals, one after the other
 *   turn/interrupt             ends a turn of this module that is still waiting, as interrupted
 *   account/read               a ChatGPT sign-in, with FAKE_FIX_CHATGPT set
 *   thread/start               a conversation on the openai provider, with FAKE_FIX_CHATGPT set
 */
const textOf = (params) => ((params.input || []).find((c) => c.type === 'text') || {}).text || '';
/* Turns of this module still waiting on the user, by turn id: the thread they are in. */
const waiting = new Map();

async function run(threadId, turnId, text, fake, input) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const reply = (r) => n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: typeof r === 'string' ? r : JSON.stringify(r) }, completedAtMs: Date.now() });
  const end = (status = 'completed', error = null) => n('turn/completed', { turn: { id: turnId, items: [], status, error } });
  const base = { threadId, turnId, startedAtMs: Date.now() };
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  if (text === 'net-rules') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c1', command: 'curl https://example.com', cwd: '/w', reason: 'network',
      availableDecisions: ['accept', 'acceptForSession', { applyNetworkPolicyAmendment: { network_policy_amendment: { host: 'evil.example', action: 'deny' } } }, 'cancel'],
      networkApprovalContext: { host: 'example.com', protocol: 'https' },
      proposedNetworkPolicyAmendments: [{ host: 'evil.example', action: 'deny' }, { host: 'example.com', action: 'allow' }, { host: 'cdn.example', action: 'allow' }] }));
  } else if (text === 'net-socks') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c2', command: 'nc proxy.example 1080', cwd: '/w', reason: 'network',
      networkApprovalContext: { host: 'proxy.example', protocol: 'socks5' }, proposedNetworkPolicyAmendments: [] }));
  } else if (text === 'run-listed') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c3', command: 'make test', cwd: '/w', reason: null,
      availableDecisions: ['accept', 'acceptForSession', 'cancel'] }));
  } else if (text === 'run-newline') {
    reply(await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: 'c4', command: 'bash -lc "echo a\necho b"', cwd: '/w', reason: null,
      proposedExecpolicyAmendment: ['echo a\necho b'] }));
  } else if (text === 'perm-paths') {
    const entry = (access, p) => ({ access, path: { type: 'path', path: p } });
    reply(await fake.ask('item/permissions/requestApproval', { ...base, itemId: 'p1', cwd: '/w', reason: null,
      permissions: { network: null, fileSystem: { entries: [entry('read', '/w/src/app.js'), entry('write', '/w/docs')] } } }));
  } else if (text === 'mcp-connector') {
    reply(await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'codex_apps', mode: 'form',
      message: 'Allow the ledger MCP server to run tool "delete_rows"?', requestedSchema: { type: 'object', properties: {} },
      _meta: { codex_approval_kind: 'mcp_tool_call', connector_id: 'connector_ledger', connector_name: 'Ledger', riskLevel: 'high', subtitle: 'Deletes rows for good',
        persist: ['session', 'always'], tool_name: 'delete_rows', tool_params: { count: 2, ids: ['a', 'b'] },
        tool_params_display: [{ name: 'count', value: 2, display_name: 'Rows' }, { name: 'ids', value: ['a', 'b'] }] } }));
  } else if (text === 'mcp-unnamed') {
    reply(await fake.ask('mcpServer/elicitation/request', { threadId, turnId, mode: 'form', message: 'Allow this tool to run?', requestedSchema: { type: 'object', properties: {} },
      _meta: { codex_approval_kind: 'mcp_tool_call', tool_name: 'delete_rows', tool_params: {} } }));
  } else if (text === 'url') {
    reply(await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'url', message: 'Sign in to the ledger to continue.',
      url: 'https://ledger.example.com/login', elicitationId: 'login-1', _meta: null }));
  } else if (text === 'ask-blocking' || text === 'ask-free') {
    const blocking = text === 'ask-blocking';
    if (blocking) waiting.set(turnId, threadId);
    const r = await fake.ask('item/tool/requestUserInput', { ...base, itemId: 'q1', isBlocking: blocking, autoResolutionMs: blocking ? null : 60000, questions: [
      { id: 'colour', header: 'Colour', question: 'Which colour?', isOther: false, isSecret: false, options: [{ label: 'Red', description: '' }, { label: 'Blue', description: '' }] }] });
    /* A stop answers the request before it interrupts the turn: the turn waits a little for that interrupt, which
       ends it, before it replies with the answer it got. */
    if (blocking) {
      for (let i = 0; i < 150 && waiting.has(turnId); i++) await new Promise((res) => setTimeout(res, 10));
      if (!waiting.has(turnId)) return;
    }
    waiting.delete(turnId);
    reply(r);
  } else if (text === 'form') {
    reply(await fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'ledger', mode: 'form', message: 'Which currency?',
      requestedSchema: { type: 'object', properties: { currency: { type: 'string', enum: ['USD', 'EUR'] } }, required: ['currency'] }, _meta: null }));
  } else if (text === 'denials') {
    for (let i = 1; i <= 12; i++) {
      n('item/autoApprovalReview/completed', { startedAtMs: i, completedAtMs: i + 1, reviewId: `den-${i}`, targetItemId: `c${i}`, decisionSource: 'agent',
        review: { status: 'denied', riskLevel: 'low', userAuthorization: 'low', rationale: `Denied ${i}.` }, action: { type: 'command', source: 'unifiedExec', command: `rm /tmp/${i}`, cwd: '/w' } });
    }
    reply('Denied.');
  } else if (text === 'bio-code' || text === 'bio-words') {
    const message = text === 'bio-code'
      ? JSON.stringify({ error: { code: 'bio_policy', message: 'Request blocked.' } })
      : 'This content was flagged for possible biological risk. Try something else.';
    const error = { message, codexErrorInfo: 'other', additionalDetails: null };
    n('error', { error, willRetry: false });
    end('failed', error);
    return;
  } else if (text === 'figures') {
    n('item/completed', { item: { type: 'userMessage', id: `u-${turnId}`, content: [...input] }, completedAtMs: Date.now() });
    const review = (id, status, rationale, action, startedAtMs, completedAtMs) => {
      n('item/autoApprovalReview/started', { startedAtMs, reviewId: id, targetItemId: `t-${id}`, review: { status: 'inProgress', riskLevel: null, userAuthorization: null, rationale: null }, action });
      n('item/autoApprovalReview/completed', { startedAtMs, completedAtMs, reviewId: id, targetItemId: `t-${id}`, decisionSource: 'agent', review: { status, riskLevel: 'low', userAuthorization: 'high', rationale }, action });
    };
    review('ok-1', 'approved', 'Reading is fine.', { type: 'command', source: 'unifiedExec', command: 'cat README.md', cwd: '/w' }, 1000, 1400);
    review('no-1', 'denied', null, { type: 'execve', source: 'unifiedExec', program: '/bin/rm', argv: ['rm', '-rf', '/w/out'], cwd: '/w' }, 2000, 2600);
    review('wr-1', 'approved', null, { type: 'writeStdin', processId: '7', stdin: '' }, 3000, 3100);
    const cmd = { type: 'commandExecution', id: 'cmd-skill', command: 'cat /home/u/.codex/skills/fix-tests/SKILL.md', cwd: '/w', processId: null, source: 'agent',
      status: 'completed', commandActions: [{ type: 'read', command: 'cat /home/u/.codex/skills/fix-tests/SKILL.md', name: 'SKILL.md', path: '/home/u/.codex/skills/fix-tests/SKILL.md' }],
      aggregatedOutput: '# Fix tests', exitCode: 0, durationMs: 5 };
    n('item/started', { item: { ...cmd, status: 'inProgress', aggregatedOutput: null, exitCode: null }, startedAtMs: Date.now() });
    n('item/completed', { item: cmd, completedAtMs: Date.now() });
    n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Done.', phase: 'final_answer',
      memoryCitation: { entries: [{ path: '/home/u/.codex/memories/notes.md', lineStart: 3, lineEnd: 5, note: 'The user prefers small commits.' }], threadIds: [] } }, completedAtMs: Date.now() });
  } else if (text === 'three') {
    const got = [];
    for (let i = 1; i <= 3; i++) {
      const r = await fake.ask('item/commandExecution/requestApproval', { ...base, itemId: `c${i}`, command: `echo ${i}`, cwd: '/w', reason: null });
      got.push(r && r.decision);
    }
    reply(`The commands were ${got.join(', ')}.`);
  }
  end();
}

const TEXTS = new Set(['net-rules', 'net-socks', 'run-listed', 'run-newline', 'perm-paths', 'mcp-connector', 'mcp-unnamed', 'url', 'ask-blocking', 'ask-free', 'form',
  'denials', 'bio-code', 'bio-words', 'figures', 'three']);

function handle(method, params, fake) {
  if (method === 'turn/start' && TEXTS.has(textOf(params))) {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { run(params.threadId, turnId, textOf(params), fake, params.input || []); });
    return true;
  }
  if (method === 'turn/interrupt' && waiting.has(params.turnId)) {
    const threadId = waiting.get(params.turnId);
    waiting.delete(params.turnId);
    fake.reply({});
    fake.send({ method: 'turn/completed', params: { threadId, turn: { id: params.turnId, items: [], status: 'interrupted', error: null } } });
    return true;
  }
  if (method === 'account/read' && process.env.FAKE_FIX_CHATGPT) {
    fake.reply({ account: { type: 'chatgpt', email: 'someone@example.com', planType: 'plus' }, requiresOpenaiAuth: true });
    return true;
  }
  if (method === 'thread/start' && process.env.FAKE_FIX_CHATGPT) {
    const t = { ...fake.thread(fake.uuid(), params.cwd || '/w'), modelProvider: 'openai' };
    fake.threads.set(t.id, t);
    fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: 'openai', reasoningEffort: 'medium', approvalPolicy: 'on-request',
      sandbox: { type: 'readOnly', networkAccess: false } });
    return true;
  }
  return false;
}

module.exports = { handle };
