// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/parts/96t-codex-items.js, loaded through FAKE_CODEX_EXTRA.
 *
 *   thread/list            the newest: NAMELESS (no name), OWN (named 'Own name'); the spawned: SUB, a sub-agent with
 *                          the nickname 'scout' and no name; the archived: none
 *   thread/read of REPLAY  its head with the rollout path FAKE_CODEX_ITEMS_ROLLOUT and folder /w; with its turns when
 *                          includeTurns is set
 *   thread/turns/list      REPLAY's two turns a page at a time, oldest first; no turns for any other thread
 *   mcpServerStatus/list   the docs server, with the tool `search` titled 'Search the docs' and with the words its
 *                          _meta gives for a call running and done, and `raw` titled only in its annotations; and the
 *                          plan server, whose tool has no title; the request written to the log like every request
 *   turn/start "items"     a turn that says the docs server is ready, then runs a search command, an image view and a
 *                          call of each MCP tool, and one made through an app
 */
const NAMELESS = '01a2b000-0000-7000-8000-000000000001';
const OWN = '01a2b000-0000-7000-8000-000000000002';
const SUB = '01a2b000-0000-7000-8000-000000000003';
const REPLAY = '01a2b000-0000-7000-8000-000000000004';
const PARENT = '01a2b000-0000-7000-8000-000000000005';
const PLAN_PLUGIN = 'agent-work-plan@test-market';

const row = (fake, id, more = {}) => ({ ...fake.thread(id, '/w'), ...more });

/* REPLAY's turns, as Codex gives them with every item. */
const TURNS = [
  { id: 'turn-a', status: 'completed', startedAt: 1797000000, completedAt: 1797000060, error: null, items: [
    { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Fix the total', text_elements: [] }] },
    { type: 'reasoning', id: 'r1', summary: ['Reading the code.'], content: [] },
    { type: 'commandExecution', id: 'c1', command: "/bin/bash -lc 'cat report.py'", cwd: '/w', status: 'completed', aggregatedOutput: 'x = 1\n', exitCode: 0,
      commandActions: [{ type: 'read', command: 'cat report.py', name: 'report.py', path: '/w/report.py' }], source: 'agent', processId: null, durationMs: 3 },
    { type: 'fileChange', id: 'f1', status: 'completed', completedAtMs: 1797000030000,
      changes: [{ path: '/w/report.py', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1,2 @@\n-x = 1\n+x = 2\n+y = 3\n' }] },
    { type: 'agentMessage', id: 'a1', text: 'Fixed it.' },
  ] },
  { id: 'turn-b', status: 'completed', startedAt: 1797000100, completedAt: 1797000160, error: null, items: [
    { type: 'userMessage', id: 'u2', content: [{ type: 'text', text: 'Add notes', text_elements: [] }] },
    { type: 'fileChange', id: 'f2', status: 'completed', completedAtMs: 1797000110000, changes: [{ path: '/w/notes/todo.txt', kind: { type: 'add' }, diff: 'one\ntwo\n' }] },
    { type: 'fileChange', id: 'f3', status: 'declined', changes: [{ path: '/w/secret.txt', kind: { type: 'add' }, diff: 'no\n' }] },
    { type: 'fileChange', id: 'f4', status: 'completed', changes: [{ path: '/w/old.txt', kind: { type: 'delete' }, diff: 'gone\n' },
      { path: '/elsewhere/moved.txt', kind: { type: 'update', move_path: '/w/new.txt' }, diff: '@@ -1 +1 @@\n-a\n+b\n' }] },
    { type: 'imageView', id: 'i1', path: '/w/chart.png' },
    { type: 'mcpToolCall', id: 'mc1', server: 'docs', tool: 'search', arguments: { q: 'totals' }, status: 'completed', pluginId: null,
      result: { content: [{ type: 'text', text: 'found' }] } },
    { type: 'agentMessage', id: 'a2', text: 'Added notes.' },
  ] },
];

const STATUS = [
  { name: 'docs', pluginId: null, serverInfo: { name: 'docs-mcp', title: 'Docs Search', version: '1' },
    tools: { search: { name: 'search', title: 'Search the docs', inputSchema: {}, _meta: { 'openai/toolInvocation/invoking': 'Searching the docs', 'openai/toolInvocation/invoked': 'Searched the docs' } },
      raw: { name: 'raw', inputSchema: {}, annotations: { title: 'Raw access' } } },
    resources: [], resourceTemplates: [], authStatus: 'unsupported' },
  { name: 'work_plan', pluginId: PLAN_PLUGIN, serverInfo: { name: 'work-plan', title: null, version: '1' },
    tools: { set_row: { name: 'set_row', inputSchema: {} } }, resources: [], resourceTemplates: [], authStatus: 'unsupported' },
];

async function itemsTurn(threadId, turnId, fake) {
  const n = (method, params) => fake.send({ method, params: { threadId, turnId, ...params } });
  const both = (item) => { n('item/started', { item: { ...item, status: 'inProgress' } }); n('item/completed', { item }); };
  n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  /* As Codex says a server of the thread has started. */
  fake.send({ method: 'mcpServer/startupStatus/updated', params: { threadId, name: 'docs', status: 'ready', error: null } });
  both({ type: 'commandExecution', id: 'lc1', command: "/bin/bash -lc 'rg -n total src'", cwd: '/w', status: 'completed', aggregatedOutput: '', exitCode: 0, source: 'agent',
    processId: null, durationMs: 1, commandActions: [{ type: 'search', command: 'rg -n total src', path: 'src', query: 'total' }, { type: 'mystery', command: 'x' }] });
  both({ type: 'imageView', id: 'li1', path: '/w/chart.png' });
  both({ type: 'mcpToolCall', id: 'lm1', server: 'docs', tool: 'search', arguments: { q: 'a' }, status: 'completed', pluginId: null, result: { content: [{ type: 'text', text: 'ok' }] } });
  both({ type: 'mcpToolCall', id: 'lm2', server: 'docs', tool: 'raw', arguments: {}, status: 'completed', pluginId: null, result: { content: [] } });
  both({ type: 'mcpToolCall', id: 'lm3', server: 'work_plan', tool: 'set_row', arguments: {}, status: 'completed', pluginId: PLAN_PLUGIN, result: { content: [] } });
  both({ type: 'mcpToolCall', id: 'lm4', server: 'codex_apps', tool: 'create_issue', arguments: {}, status: 'completed', pluginId: null, result: { content: [] },
    appContext: { connectorId: 'connector_linear', appName: 'Linear', actionName: null, linkId: null, resourceUri: null } });
  n('item/completed', { item: { type: 'agentMessage', id: `m-${turnId}`, text: 'Done.' } });
  n('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
}

function handle(method, params, fake) {
  if (method === 'thread/list' && !params.cwd && !params.ancestorThreadId) {
    if (params.archived) { fake.reply({ data: [], nextCursor: null }); return true; }
    const spawned = (params.sourceKinds || []).includes('subAgentThreadSpawn');
    fake.reply({ data: spawned
      ? [row(fake, SUB, { preview: 'Look around', agentNickname: 'scout', parentThreadId: PARENT, source: { subAgent: { thread_spawn: { parent_thread_id: PARENT, depth: 1, agent_nickname: 'scout' } } } })]
      : [row(fake, NAMELESS), row(fake, OWN, { name: 'Own name' })], nextCursor: null });
    return true;
  }
  if (method === 'thread/read' && params.threadId === REPLAY) {
    fake.reply({ thread: { ...row(fake, REPLAY), path: process.env.FAKE_CODEX_ITEMS_ROLLOUT || null, turns: params.includeTurns ? TURNS : [] } });
    return true;
  }
  if (method === 'thread/turns/list') {
    if (params.threadId !== REPLAY) { fake.reply({ data: [], nextCursor: null }); return true; }
    const at = params.cursor === 'page-2' ? 1 : 0;
    fake.reply({ data: [TURNS[at]], nextCursor: at === 0 ? 'page-2' : null });
    return true;
  }
  if (method === 'mcpServerStatus/list') { fake.reply({ data: STATUS, nextCursor: null }); return true; }
  if (method === 'turn/start' && ((params.input || []).find((c) => c.type === 'text') || {}).text === 'items') {
    const turnId = `turn-${fake.uuid()}`;
    fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    setImmediate(() => { itemsTurn(params.threadId, turnId, fake); });
    return true;
  }
  return false;
}

module.exports = { handle, NAMELESS, OWN, SUB, REPLAY, PLAN_PLUGIN, TURNS };
