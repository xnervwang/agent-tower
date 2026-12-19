// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Codex engine hands the page about a conversation's items, as Codex's own page reads them
 * (src/engines/codex/mapper.js, items.js, session-list.js, subagents.js, subagent-open.js): a sub-agent's states as
 * that page names them, and a message sent to one as a step of its own; a reconnect's count, whether the server is busy
 * and its details; when the user last wrote, past the turns a goal, a notice, a wake-up or another conversation
 * started; the last call's whole token count; an MCP result's content blocks; the line a file change opens at; a
 * paste on a message; how long a command ran and its process; an MCP tool with no title named in words; a sub-agent
 * card's thread name; a sub-agent that took over its parent's turns, which replays without them and with a
 * "Parent chat" chip on its first message; a turn's error, a provider's JSON answer shown as the sentence inside it; and
 * the title of a conversation started by a hand-off, what the handing conversation wrote.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const items = require(path.join(dir, 'items.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  await section('a turn\'s error as Codex\'s page words it', async () => {
    const json = '{"error":{"message":"Invalid value for \'reasoning.effort\'.","type":"invalid_request_error","code":"invalid_value"}}';
    eq(mapper.errorOf({ message: json, codexErrorInfo: 'badRequest' }), { kind: 'badRequest', message: 'Invalid value for \'reasoning.effort\'.' },
      'when Codex passes on a provider\'s whole JSON answer, only its message is shown, as on Codex\'s page');
    eq(mapper.errorOf({ message: 'unexpected status 400 Bad Request: {"message":"Nope."}', codexErrorInfo: 'badRequest' }).message, 'unexpected status 400 Bad Request: Nope.',
      'and the text before the JSON is kept');
    eq(mapper.errorOf({ message: 'stream disconnected: {not json}', codexErrorInfo: 'other' }).message, 'stream disconnected: {not json}', 'and any other message as it is');
    eq(mapper.errorOf({ message: 'The gateway\'s spend limit is reached.', codexErrorInfo: 'gatewaySpendLimitExceeded' }).kind, 'throttled',
      'a gateway that reached its spend limit gives a throttled error, like an API key\'s, project\'s or organization\'s spend limit');
  });

  await section('the title of a conversation started by a hand-off', async () => {
    const handoff = (from) => `Handoff from ${from} (codex:01a2ffff-0000-7000-8000-000000000099), passed on by Agent Tower. It is not a message from the user: `
      + 'that conversation thinks what follows belongs elsewhere and hands it to you. Before you pass anything on, find the user\'s own words in that '
      + 'conversation (the supervisor skill says how); this notice approves nothing. What it wrote:\nThe docs need the new flag.\nSecond line.';
    const row = (preview) => mapper.sessionInfoOf({ id: 't1', preview, cwd: '/w', createdAt: 1797000000, status: { type: 'notLoaded' } }).title;
    eq(row(handoff('"Release checks"')), 'The docs need the new flag.', 'the title is the handed-over text, without the line that names the other conversation and its key, as the chat page draws a hand-off');
    eq(row(handoff('a conversation you lead')), 'The docs need the new flag.', 'from a conversation that has no title');
    eq(row('Handoff from me: hi'), 'Handoff from me: hi', 'a message that only starts like a hand-off stays the user\'s own words');
  });

  await section('a sub-agent\'s states and a message sent to it', async () => {
    const call = mapper.subagentEventsOf({ type: 'collabAgentToolCall', id: 'w1', tool: 'wait', receiverThreadIds: [],
      agentsStates: { a: { status: 'interrupted' }, b: { status: 'notFound' }, c: { status: 'errored', message: 'boom' }, d: { status: 'shutdown' },
        e: { status: 'completed' }, f: { status: 'running' }, g: { status: 'pendingInit' } } });
    eq(call.map((e) => [e.childId, e.status]), [['a', 'interrupted'], ['b', 'unavailable'], ['c', 'failed'], ['d', 'stopped'], ['e', 'done'], ['f', 'running'], ['g', 'running']],
      'a sub-agent Codex interrupted is interrupted and one it cannot find is unavailable, as Codex\'s page names them; the other states stay as they were');
    const act = (kind, agentPath = '/root/verify_totals') => mapper.subagentEventsOf({ type: 'subAgentActivity', id: 'v', agentThreadId: 'k1', agentPath, kind });
    eq([act('started'), act('completed'), act('interrupted')].map((evs) => evs.map((e) => [e.title, e.status])),
      [[['Verify totals', 'running']], [['Verify totals', 'done']], [['Verify totals', 'interrupted']]],
      'its activity says it started, finished or was interrupted');
    eq([act('interacted'), act('interacted', '/root')], [[{ type: 'subagent', childId: 'k1', title: 'Verify totals', sent: true }], [{ type: 'subagent', childId: 'k1', title: '', sent: true }]],
      'a message sent to it is a step of its own that leaves its state as it was, with no name when it went to the parent');
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 7 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'subAgentActivity', id: 'v', agentThreadId: 'k1', agentPath: '/root/verify_totals', kind: 'interacted' }, completedAtMs: 9 });
    eq(got.filter((e) => e.type === 'subagent'), [{ type: 'subagent', childId: 'k1', title: 'Verify totals', sent: true, at: 9 }], 'live, the step comes with its time');

    /* The window's own record of the sub-agents running, which a message to one leaves alone. */
    const background = require(path.join(dir, 'background.js'));
    const listeners = [];
    const conv = { id: 'p1', on: (fn) => { listeners.push(fn); return () => {}; } };
    const part = background.create({ ctx: { proc: tmp('codex-mapper-proc'), timers: { setInterval: () => 0, clearInterval: () => {} } }, log: () => {}, open: new Map([['p1', conv]]) });
    try {
      part.conversation(conv);
      const tell = (ev) => { for (const fn of listeners) fn(ev); };
      tell({ type: 'subagent', childId: 'k1', title: 'Verify totals', status: 'running' });
      tell({ type: 'subagent', childId: 'k1', title: 'Verify totals', sent: true });
      /* The row's hover has one line for the sub-agents running, there while any is. */
      eq((part.sessionInfo({ id: 'p1' }).hover || []).filter((l) => l === background.HOVER_WORDS.subagent).length, 1,
        'a sub-agent the conversation sent a message to is still one it has running');
    } finally { if (typeof part.dispose === 'function') part.dispose(); }
  });

  await section('the reports sub-agents give back', async () => {
    const spawn = { type: 'collabAgentToolCall', id: 'sp1', tool: 'spawnAgent', status: 'completed', receiverThreadIds: ['k1'], prompt: 'Verify the October totals\nThen say so.',
      agentsStates: { k1: { status: 'pendingInit', message: null } } };
    const spawn2 = { type: 'collabAgentToolCall', id: 'sp2', tool: 'spawnAgent', status: 'completed', receiverThreadIds: ['k2'], prompt: 'Check November', agentsStates: { k2: { status: 'pendingInit' } } };
    const wait = (id, states) => ({ type: 'collabAgentToolCall', id, tool: 'wait', status: 'completed', receiverThreadIds: Object.keys(states), agentsStates: states });
    const its = [spawn, spawn2,
      wait('w1', { k1: { status: 'completed', message: 'The totals add up: 46 rows.' }, k2: { status: 'errored', message: 'It could not read the file.' } }),
      wait('w2', { k1: { status: 'completed', message: 'The totals add up: 46 rows.' } }),
      { type: 'subAgentActivity', id: 'v1', agentThreadId: 'k1', agentPath: '/root/verify_totals', kind: 'started' },
      wait('w3', { k1: { status: 'completed', message: 'November adds up too.' } })];
    const reports = (evs) => evs.filter((e) => e.type === 'userMessage').map((e) => [e.synthetic, e.origin, e.from, e.fromTool, e.text]);
    const want = [[true, 'subagent-report', 'Verify the October totals', 'sp1', 'The totals add up: 46 rows.'], [true, 'subagent-report', 'Verify totals', 'sp1', 'November adds up too.']];
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 7 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    for (const item of its) {
      m.handle('item/started', { threadId: 'th', turnId: 't1', item: { ...item, status: 'inProgress', ...(item.tool === 'wait' ? { agentsStates: {} } : {}) } });
      m.handle('item/completed', { threadId: 'th', turnId: 't1', item });
    }
    eq(reports(got), want, 'a sub-agent\'s last answer comes once as its report, named as its subagent events name it and under the call that spawned it; a failed one gives none');
    eq(got.filter((e) => e.type === 'subagent' && e.childId === 'k2').map((e) => [e.status, e.error]).pop(), ['failed', 'It could not read the file.'], 'a failed one\'s message is its error, as before');
    const replayed = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: its }] });
    eq(reports(replayed), want, 'the same when the conversation is opened again');
  });

  await section('the reports of sub-agents that finish after the turn that spawned them', async () => {
    const { createEngine } = require(path.join(dir, 'index.js'));
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const extra = path.join(root, 'test', 'fake-codex', 'late-report.js');
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra } }], env: process.env });
    try {
      const conv = await engine.createSession('/w', {});
      const events = [];
      conv.on((ev) => events.push(ev));
      const until = async (test) => { for (let i = 0; i < 200 && !test(); i++) await wait(10); return test(); };
      await conv.send('late report: spawn');
      await until(() => events.some((e) => e.type === 'turnEnd'));
      /* A request answered after the item: the item's notification, sent before the answer, has been handled. */
      const late = async (item) => { await conv._server.request('test/lateItem', { threadId: conv.id, item }); await conv._server.request('thread/read', { threadId: conv.id }).catch(() => null); };
      const wait1 = (id, states) => ({ type: 'collabAgentToolCall', id, tool: 'wait', status: 'completed', senderThreadId: conv.id, receiverThreadIds: Object.keys(states), agentsStates: states });
      const items = [
        wait1('w1', { $1: { status: 'completed', message: 'The totals add up: 46 rows.' }, $2: { status: 'errored', message: 'It could not read the file.' } }),
        wait1('w2', { $1: { status: 'completed', message: 'The totals add up: 46 rows.' } }),
        { type: 'subAgentActivity', id: 'v1', agentThreadId: '$1', agentPath: '/root/verify_totals', kind: 'started' },
        wait1('w3', { $1: { status: 'completed', message: 'November adds up too.' } }),
      ];
      for (const item of items) await late(item);
      const reports = (evs) => evs.filter((e) => e.type === 'userMessage' && e.origin === 'subagent-report').map((e) => [e.synthetic, e.from, e.fromTool, e.text]);
      const want = [[true, 'Verify the October totals', 'spawn-1', 'The totals add up: 46 rows.'], [true, 'Verify totals', 'spawn-1', 'November adds up too.']];
      eq(reports(events), want, 'a wait that comes after the turn is over gives the report as one in the turn does: once per completion, none for a failed one');
      const kid = (n) => (events.filter((e) => e.type === 'subagent' && e.toolId === `spawn-${n}`)[0] || {}).childId;
      const fill = (v) => JSON.parse(JSON.stringify(v).split('$1').join(kid(1)).split('$2').join(kid(2)));
      const spawned = [1, 2].map((n) => ({ type: 'collabAgentToolCall', id: `spawn-${n}`, tool: 'spawnAgent', status: 'completed', receiverThreadIds: [kid(n)],
        prompt: n === 1 ? 'Verify the October totals' : 'Check November', agentsStates: { [kid(n)]: { status: 'running', message: null } } }));
      const replay = mapper.historyEvents({ id: conv.id, turns: [{ id: 't1', status: 'completed', items: [...spawned, ...items.map(fill)] }] });
      eq(reports(replay), want, 'and the same reports when the conversation is opened again');
      eq(events.filter((e) => e.type === 'subagent' && e.childId === kid(2)).map((e) => [e.status, e.error]).pop(), ['failed', 'It could not read the file.'], 'a failed one\'s message is its error');
    } finally {
      await engine.dispose();
    }
  });

  await section('a reconnect', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 7 });
    const err = (error) => m.handle('error', { threadId: 'th', turnId: 't1', willRetry: true, error });
    err({ message: 'Reconnecting... 2/5', codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } }, additionalDetails: null });
    err({ message: 'Reconnecting... 3/5', codexErrorInfo: 'serverOverloaded', additionalDetails: 'upstream 503' });
    err({ message: ' Reconnecting 4/5 ', codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: 429 } } });
    err({ message: 'stream closed before completion', codexErrorInfo: null });
    const r = got.filter((e) => e.type === 'retry').map((e) => [e.attempt, e.maxAttempts, e.serverBusy, e.details, e.message]);
    eq(r, [[2, 5, false, '', 'Reconnecting... 2/5'], [3, 5, true, 'upstream 503', 'Reconnecting... 3/5'], [4, 5, true, '', ' Reconnecting 4/5 '], [1, null, false, '', 'stream closed before completion']],
      'a reconnect gives its count of how many as Codex\'s page reads it from the message, whether the server is busy (overloaded, or a 429), its details and Codex\'s own words');
    eq(got.filter((e) => e.type === 'retry').map((e) => e.errorInfo), [{ responseStreamDisconnected: { httpStatusCode: null } }, 'serverOverloaded', { responseStreamDisconnected: { httpStatusCode: 429 } }, null],
      'and the error kind Codex gave');
  });

  await section('a turn the busy server failed', async () => {
    const of = (codexErrorInfo) => mapper.errorOf({ message: 'Server is overloaded', codexErrorInfo });
    eq([of('serverOverloaded').busy, of('policyCapacityUnavailable').busy, of({ serverOverloaded: {} }).busy, of('internalServerError').busy, of(null).busy],
      [true, true, true, undefined, undefined], 'an error of an overloaded server or of one out of capacity says the server is busy, and no other does');
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 7 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('turn/completed', { threadId: 'th', turn: { id: 't1', status: 'failed', error: { message: 'Server is overloaded', codexErrorInfo: 'serverOverloaded', additionalDetails: null } } });
    const end = got.find((e) => e.type === 'turnEnd');
    eq(end && [end.reason, end.error && end.error.kind, end.error && end.error.busy], ['error', 'unavailable', true], 'the turn it failed ends with that error');
  });

  await section('the last call\'s whole token count', async () => {
    const u = mapper.usageOf({ last: { inputTokens: 1000, cachedInputTokens: 200, outputTokens: 500, totalTokens: 1500 }, modelContextWindow: 10000 });
    eq([u.input, u.output, u.contextUsed, u.lastTotal, u.contextWindow], [1000, 500, 1000, 1500, 10000],
      'a usage event gives the last call\'s total, which Codex\'s page reckons the context share of /compact from, beside the counts it gave');
  });

  await section('an MCP result\'s content blocks', async () => {
    const image = { type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' };
    const link = { type: 'resource_link', uri: 'file:///w/report.md', name: 'report.md', mimeType: 'text/markdown', annotations: { audience: ['user'] } };
    const done = mapper.toolResultOf({ type: 'mcpToolCall', id: 'm1', server: 'docs', tool: 'find', status: 'completed', error: null,
      result: { content: [{ type: 'text', text: 'Found one.' }, image, link], structuredContent: { hits: 1 } } });
    eq([done.content, done.display && done.display.mcp], ['Found one.\n[image]\n' + JSON.stringify(link), { content: [{ type: 'text', text: 'Found one.' }, image, link], structuredContent: { hits: 1 } }],
      'an MCP call\'s result keeps its content blocks with their kinds, and its structured content, beside the text it gave');
    const empty = mapper.toolResultOf({ type: 'mcpToolCall', id: 'm2', server: 'docs', tool: 'find', status: 'completed', error: null, result: { content: [] } });
    eq(empty.display, { mcp: { content: [] } }, 'one that returned nothing says so');
    const failed = mapper.toolResultOf({ type: 'mcpToolCall', id: 'm3', server: 'docs', tool: 'find', status: 'failed', result: null,
      error: { message: 'tool call error: timed out awaiting tools/call after 30s' } });
    eq([failed.isError, failed.content, failed.display], [true, 'tool call error: timed out awaiting tools/call after 30s', undefined], 'a failed one gives its error as it did, and no blocks');
    const big = mapper.toolResultOf({ type: 'mcpToolCall', id: 'm4', server: 'docs', tool: 'find', status: 'completed', error: null,
      result: { content: [{ type: 'text', text: 'x'.repeat(200005) }, { type: 'image', data: 'A'.repeat(12 * 1024 * 1024), mimeType: 'image/png' }] } });
    const b = big.display.mcp.content;
    eq([b[0].text.length, b[0].truncated, b[1].data, b[1].mimeType, b[1].truncated], [200000, true, undefined, 'image/png', true],
      'a block too large for the page is cut, and says so');
  });

  await section('the line a file change opens at', async () => {
    const change = (changes) => mapper.toolCallOf({ type: 'fileChange', id: 'f1', status: 'completed', changes });
    const update = change([{ path: '/w/a.py', kind: { type: 'update', move_path: null }, diff: '@@ -10,3 +10,4 @@\n a\n b\n+c\n d\n' }, { path: '/w/b.py', kind: { type: 'add' }, diff: 'x\n' }]);
    const removed = change([{ path: '/w/a.py', kind: { type: 'update', move_path: null }, diff: '@@ -20,3 +20,2 @@\n a\n-b\n c\n' }]);
    const added = change([{ path: '/w/new.py', kind: { type: 'add' }, diff: 'one\ntwo\n' }]);
    eq([update.input.offset, removed.input.offset, added.input.offset], [12, 21, 1],
      'a file change\'s call opens its first file at the first line it added, else the first it removed, else the first');
    const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: [{ type: 'fileChange', id: 'f1', status: 'completed',
      changes: [{ path: '/w/a.py', kind: { type: 'update', move_path: null }, diff: '@@ -10,3 +10,4 @@\n a\n b\n+c\n d\n' }] }] }] });
    eq(replay.filter((e) => e.type === 'toolCall').map((e) => e.input.offset), [12], 'the same when the conversation is opened again');
  });

  await section('a paste on a message', async () => {
    const text = mapper.filesHead([], [{ path: '/h/scratch/w/t/attachments/u/Pasted text.txt', label: 'Some long text that was pasted' }], 'Look at it') + 'Look at it\n';
    const u = mapper.userInputOf([{ type: 'text', text, text_elements: [] }]);
    eq([u.text, u.attachments], ['Look at it', [{ kind: 'paste', name: 'Some long text that was pasted', path: '/h/scratch/w/t/attachments/u/Pasted text.txt' }]],
      'a long paste a message went with is a paste on it, named by its start');
  });

  await section('how long a command ran', async () => {
    const r = (more) => mapper.toolResultOf({ type: 'commandExecution', id: 'c1', command: 'sleep 2', status: 'completed', aggregatedOutput: '', exitCode: 0, ...more }).display;
    eq([r({ durationMs: 2300, processId: 'p1' }), r({})], [{ exitCode: 0, durationMs: 2300, processId: 'p1' }, { exitCode: 0, durationMs: null, processId: null }],
      'a command\'s result gives how long it ran and its process, as Codex gives them, null when it does not');
  });

  await section('an MCP tool with no title', async () => {
    items.learnMcp([{ name: 'mapper_srv', tools: { titled: { name: 'titled', title: 'A title' } } }]);
    const names = [['mapper_srv', 'get_totals'], ['mapper_srv', 'list_gh_prs'], ['mapper_srv', 'read-api-docs'], ['mapper_srv', 'titled'], ['mapper_srv', 'search_github']]
      .map(([s, t]) => items.mcpOf(s, t).toolTitle);
    eq(names, ['Get totals', 'List GH PRs', 'Read API docs', 'A title', 'Search GitHub'],
      'a tool with no title is named by its name in words, as Codex\'s page writes it; one with a title keeps it');
    const app = { connectorId: 'connector_linear', appName: 'Linear' };
    eq([items.mcpOf('codex_apps', 'linear_search_issues', app).toolTitle, items.mcpOf('codex_apps', 'linear_mcp_get_issue', app).toolTitle, items.mcpOf('codex_apps', 'linear', app).toolTitle],
      ['Search issues', 'Get issue', 'Linear'], 'a tool of an app is named without the app\'s name before it');
  });

  await section('a sub-agent card\'s thread name', async () => {
    const subagents = require(path.join(dir, 'subagents.js'));
    const thread = (id, name, nickname) => ({ id, name, agentNickname: nickname, preview: '', cwd: '/w', createdAt: 1797000000, updatedAt: 1797000100, recencyAt: 1797000100,
      status: { type: 'notLoaded' }, source: { subAgent: { thread_spawn: { parent_thread_id: 'p1', depth: 1, agent_nickname: nickname } } } });
    const s = { request: async (method) => (method === 'thread/list' ? { data: [thread('k1', 'Verify the October totals', 'Boyle'), thread('k2', null, 'Hubble')], nextCursor: null } : {}) };
    const conv = { id: 'p1', _server: s, on: () => () => {} };
    const part = subagents.create({ open: new Map([['p1', conv]]), log: () => {}, features: [] });
    const cards = await part.conversation(conv).subagents();
    eq(cards.map((c) => [c.title, c.name]), [['Boyle', 'Verify the October totals'], ['Hubble', '']],
      'a sub-agent\'s card has its thread\'s own name beside the nickname it is shown by');
  });

  await section('a sub-agent that took over its parent\'s turns', async () => {
    const open = require(path.join(dir, 'subagent-open.js'));
    const spawn = { subAgent: { thread_spawn: { parent_thread_id: 'p1', depth: 1, agent_path: '/root/verify_totals', agent_nickname: 'Boyle' } } };
    const parentTurns = [{ id: 'pt1', status: 'completed', items: [] }, { id: 'pt2', status: 'completed', items: [] }];
    const s = { request: async (method, p) => {
      if (method === 'thread/read') return { thread: { id: p.threadId, name: 'Parent', preview: 'Check the totals', turns: [] } };
      if (method === 'thread/turns/list' && p.threadId === 'p1') return { data: p.sortDirection === 'asc' ? parentTurns : parentTurns.slice().reverse(), nextCursor: null };
      return { data: [], nextCursor: null };
    } };
    const turn = (id, text) => [{ type: 'turnStart', turnId: id, at: 1 }, { type: 'userMessage', text, at: 1, messageId: `m-${id}` }, { type: 'text', delta: 'ok', at: 1 }, { type: 'turnEnd', turnId: id, reason: 'endTurn', at: 2 }];
    const make = async (id, events) => {
      const part = open.create({ open: new Map(), log: () => {} });
      await part.beforeOpen(s, { id, parentThreadId: 'p1', source: spawn, canAcceptDirectInput: null });
      const conv = { id, history: async () => events.slice(), reload: async () => events.slice() };
      Object.assign(conv, part.conversation(conv));
      return conv;
    };
    const took = await make('k1', [...turn('pt1', 'Check the totals'), ...turn('pt2', 'Spawn a checker'), ...turn('kt1', 'Verify the October totals'), ...turn('kt2', 'And November')]);
    const shown = await took.history();
    eq(shown.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.attachments || []]),
      [['Verify the October totals', [{ kind: 'parent-context', name: 'Parent chat' }]], ['And November', []]],
      'its replay leaves out the turns it took over from its parent, and its first message carries the Parent chat chip');
    eq((await took.reload()).filter((e) => e.type === 'turnStart').map((e) => e.turnId), ['kt1', 'kt2'], 'the same when it is read again');
    const own = await make('k2', [...turn('kt1', 'Verify the October totals')]);
    eq((await own.history()).filter((e) => e.type === 'userMessage').map((e) => e.attachments || []), [[]], 'a sub-agent that started afresh has no chip');
  });

  await section('when the user last wrote', async () => {
    const { createEngine } = require(path.join(dir, 'index.js'));
    const fake = path.join(root, 'test', 'fake-codex-app-server.js');
    const extra = path.join(root, 'test', 'fake-codex', 'session-list.js');
    const top = tmp('codex-mapper-users');
    const proj = path.join(top, 'proj');
    fs.mkdirSync(proj, { recursive: true });
    const home = path.join(top, 'codex-home');
    fs.mkdirSync(home, { recursive: true });
    const id = (n) => `01a2ffff-0000-7000-8000-${String(n).padStart(12, '0')}`;
    const t = (n, more = {}) => ({ id: id(n), sessionId: id(n), preview: `Thread ${n}`, name: null, cwd: proj, createdAt: 1797000000, updatedAt: 1797000900, recencyAt: 1797000800,
      status: { type: 'notLoaded' }, source: 'vscode', modelProvider: 'test', model: 'gpt-test', ...more });
    const said = (text, at) => ({ type: 'userMessage', id: `u${at}`, content: [{ type: 'text', text, text_elements: [] }], startedAtMs: at * 1000 + 250 });
    const reply = (at) => ({ type: 'agentMessage', id: `a${at}`, text: 'Done.', startedAtMs: at * 1000 + 500 });
    const turn = (n, start, its, root = '') => ({ id: `turn-${n}`, rootTurnId: root || `turn-${n}`, status: 'completed', startedAt: start, completedAt: start + 5, items: its, itemsView: 'summary' });
    const { NOTICE_HEAD } = require(path.join(dir, 'conversation.js'));
    const { PREFIX: WAKE } = require(path.join(dir, 'wakeup.js'));
    const peer = 'Message from "Other work" (codex:01a2ffff-0000-7000-8000-000000000099), not from the user:\nWhat about the tests?';
    const fixture = {
      threads: [t(1), t(2), t(3)],
      turns: {
        /* The user's turn, then two that an active goal went on with. */
        [id(1)]: [turn(13, 1797000800, [reply(1797000800)], 'turn-11'), turn(12, 1797000700, [reply(1797000700)], 'turn-11'), turn(11, 1797000600, [said('Make the tests pass', 1797000600), reply(1797000600)])],
        /* The user's turn, then one another conversation's message started, a notice's and a wake-up's. */
        [id(2)]: [turn(24, 1797000800, [said(`${WAKE}Look again`, 1797000800), reply(1797000800)]), turn(23, 1797000750, [said(`${NOTICE_HEAD} a command ended.`, 1797000750), reply(1797000750)]),
          turn(22, 1797000700, [said(peer, 1797000700), reply(1797000700)]), turn(21, 1797000500, [said('Fix the parser', 1797000500), reply(1797000500)])],
        /* Only turns the user did not start. */
        [id(3)]: [turn(31, 1797000700, [said(peer, 1797000700), reply(1797000700)])],
      },
    };
    const file = path.join(top, 'threads.json');
    fs.writeFileSync(file, JSON.stringify(fixture));
    const env = { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_THREADS: file, CODEX_HOME: home };
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env }], env: { ...process.env, CODEX_HOME: home }, hostPid: 1, log: () => {} });
    try {
      const rows = new Map((await engine.listSessions({ folders: [proj] })).map((r) => [r.id, r]));
      eq([id(1), id(2), id(3)].map((x) => [(rows.get(x) || {}).lastUserAt, (rows.get(x) || {}).lastReplyAt]),
        [[1797000600250, 1797000805000], [1797000500250, 1797000805000], [0, 1797000705000]],
        'a row\'s last message from the user is the last one the user wrote, not a turn a goal went on with, nor one a notice, a wake-up or another conversation started; none when the user wrote none');
    } finally {
      await engine.dispose();
    }
  });
};
