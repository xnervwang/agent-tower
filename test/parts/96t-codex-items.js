// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's timeline gives the page beyond the bare calls, live and when it is opened again
 * (src/engines/codex/items.js and the mapper), against the stand-in app-server with test/fake-codex/items.js where the
 * engine is driven: what Codex read a command as; an image view's path; the reasoning summary as Codex streams it,
 * the same text as the replay's; the files a turn changed, in the same shape live and replayed; the plan updates a
 * replay takes from the rollout, each where it came, also when the turns are read a page at a time; an MCP call's
 * server and tool apart, titled as Codex's own page titles them; a command's exit code; the prompt Codex wrote for a
 * review, on the review's row; and a listed or opened conversation titled by the name in Codex's session index when
 * Codex's own row has none.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const native = require(path.join(dir, 'native.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'items.js');
  const F = require(extra);
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  /* A replay or a live run as one token per event the page draws a row for. */
  const shape = (evs) => evs.filter((e) => !['usage', 'toolResult', 'options', 'commands', 'pending'].includes(e.type)).map((e) => {
    if (e.type === 'toolCall' && e.name === 'todowrite') return `plan ${e.input.todos.map((t) => t.status[0]).join('')}`;
    if (e.type === 'toolCall') return e.name;
    if (e.type === 'other') return e.kind;
    if (e.type === 'userMessage') return `user ${e.text}`;
    return e.type;
  });

  /* REPLAY's rollout: two turns, with the plan updates Codex's turns leave out. */
  const rolloutDir = tmp('codex-items-rollout');
  const rollout = path.join(rolloutDir, 'rollout.jsonl');
  const at = (s) => `2026-12-13T10:00:${String(s).padStart(2, '0')}.000Z`;
  const plan = (callId, states, s, turnId) => ({ timestamp: at(s), type: 'response_item', payload: { type: 'function_call', name: 'update_plan', call_id: callId,
    arguments: JSON.stringify({ explanation: `Plan ${callId}`, plan: states.map((st, i) => ({ step: `Step ${i + 1}`, status: st })) }),
    ...(turnId ? { internal_chat_message_metadata_passthrough: { turn_id: turnId } } : {}) } });
  const done = (id, turnId) => ({ timestamp: at(1), type: 'event_msg', payload: { type: 'item_completed', turn_id: turnId, item: { type: 'X', id } } });
  const call = (id, name) => ({ timestamp: at(1), type: 'response_item', payload: { type: 'function_call', name, call_id: id, arguments: '{}' } });
  fs.writeFileSync(rollout, [
    { timestamp: at(0), type: 'session_meta', payload: { id: F.REPLAY } },
    { timestamp: at(0), type: 'event_msg', payload: { type: 'task_started', turn_id: 'turn-a' } },
    done('u1', 'turn-a'),
    plan('p0', ['in_progress', 'pending'], 2, 'turn-a'),
    { timestamp: at(3), type: 'response_item', payload: { type: 'reasoning', id: 'r1', summary: [] } },
    call('c1', 'exec_command'), done('c1', 'turn-a'),
    { timestamp: at(4), type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', call_id: 'f1', input: '' } }, done('f1', 'turn-a'),
    plan('p1', ['completed', 'in_progress'], 5, 'turn-a'),
    { timestamp: at(6), type: 'response_item', payload: { type: 'message', id: 'a1', role: 'assistant', content: [] } },
    { timestamp: at(7), type: 'event_msg', payload: { type: 'task_started', turn_id: 'turn-b' } },
    plan('p2', ['pending'], 8),
    { timestamp: at(8), type: 'response_item', payload: { type: 'function_call_output', call_id: 'p2', output: 'Plan updated' } },
    { timestamp: at(9), type: 'response_item', payload: { type: 'message', id: 'not-an-item', role: 'developer', content: [] } },
    plan('p3', ['completed'], 10, 'turn-b'),
    done('u2', 'turn-b'),
    plan('pz', ['pending'], 11, 'turn-z'),
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');

  await section('what a command and an image view give', async () => {
    const cmd = (actions) => mapper.toolCallOf({ type: 'commandExecution', id: 'c1', command: "/bin/bash -lc 'cat a.txt'", cwd: '/w', commandActions: actions });
    eq(cmd([{ type: 'read', command: 'cat a.txt', name: 'a.txt', path: '/w/a.txt', extra: 1 }, { type: 'search', command: 'rg -n x', path: null, query: 'x' },
      { type: 'listFiles', command: 'ls', path: 'src' }, { type: 'unknown', command: 'make' }, { type: 'mystery', command: 'y' }, null]).input,
    { command: "/bin/bash -lc 'cat a.txt'", cwd: '/w', commandActions: [{ type: 'read', command: 'cat a.txt', name: 'a.txt', path: '/w/a.txt' },
      { type: 'search', command: 'rg -n x', query: 'x' }, { type: 'listFiles', command: 'ls', path: 'src' }, { type: 'unknown', command: 'make' }] },
    'a command\'s call says what Codex read it as: a read of a file, a search, a listing, or a command it could not place, with only the fields Codex gives each');
    eq([cmd([]).input, cmd(undefined).input], [{ command: "/bin/bash -lc 'cat a.txt'", cwd: '/w' }, { command: "/bin/bash -lc 'cat a.txt'", cwd: '/w' }],
      'a command Codex gives no actions for has none');
    eq(mapper.toolCallOf({ type: 'imageView', id: 'i1', path: '/w/charts/october.png' }), { id: 'i1', name: 'read', input: { path: '/w/charts/october.png' } },
      'an image view is a read of the image\'s path as Codex resolved it, which the page loads to draw it');
  });

  await section('an MCP call\'s names', async () => {
    const items = require(path.join(dir, 'items.js'));
    items.learnMcp([
      { name: 'pure_srv', serverInfo: { name: 'pure', title: 'Not used' }, tools: { a: { name: 'a', title: 'Tool A', annotations: { title: 'Not this' } }, b: { name: 'b', annotations: { title: 'Tool B' } },
        c: { name: 'c', title: 'C' }, d: { name: 'd', title: 'Look up', _meta: { 'openai/toolInvocation/invoking': ' Looking it up ', 'openai/toolInvocation/invoked': 'Looked it up' } } } },
    ]);
    const mcp = (server, tool, appContext = null) => mapper.toolCallOf({ type: 'mcpToolCall', id: 'm1', server, tool, arguments: { q: 1 }, appContext });
    eq([mcp('pure_srv', 'a').mcp, mcp('pure_srv', 'b').mcp, mcp('pure_srv', 'c').mcp, mcp('pure_srv', 'd').mcp, mcp('pure_none', 'e').mcp], [
      { server: 'pure_srv', tool: 'a', serverTitle: 'Pure Srv', toolTitle: 'Tool A' }, { server: 'pure_srv', tool: 'b', serverTitle: 'Pure Srv', toolTitle: 'Tool B' },
      { server: 'pure_srv', tool: 'c', serverTitle: 'Pure Srv', toolTitle: 'C' }, { server: 'pure_srv', tool: 'd', serverTitle: 'Pure Srv', toolTitle: 'Look up', invoking: 'Looking it up', invoked: 'Looked it up' },
      { server: 'pure_none', tool: 'e', serverTitle: 'Pure None', toolTitle: 'E' }],
    'an MCP call names its server and tool apart, with the tool\'s title or else its annotations\' title, none that repeats its name, and the words its _meta gives for a call running and done');
    eq(['work_plan', 'github-mcp', 'openai_docs', 'gh_prs', 'set_up_and_go', 'ci'].map(items.titleOf), ['Work Plan', 'GitHub MCP', 'OpenAI Docs', 'GH PRs', 'Set up and Go', 'CI'],
      'the server is titled as Codex\'s own page writes its name');
    eq(mcp('codex_apps', 'x', { connectorId: 'connector_1', appName: 'Linear' }).mcp.serverTitle, 'Linear', 'a call made through an app is titled by the app');
    eq([mcp('pure_srv', 'a').name, mcp('pure_srv', 'a').input], ['pure_srv_a', { q: 1 }], 'its name and its input stay as they were');
    items.learnMcp([{ name: 'pure_srv', tools: {} }]);
    eq(mcp('pure_srv', 'a').mcp.toolTitle, 'Tool A', 'a listing of a server that has not started yet keeps the tools\' titles an earlier one gave');
    eq([mapper.toolResultOf({ type: 'commandExecution', id: 'c1', command: 'true', status: 'completed', aggregatedOutput: null, exitCode: 0 }).display,
      mapper.toolResultOf({ type: 'commandExecution', id: 'c2', command: 'false', status: 'failed', aggregatedOutput: '', exitCode: 1 }).display,
      mapper.toolResultOf({ type: 'commandExecution', id: 'c3', command: 'x', status: 'completed', aggregatedOutput: 'x', exitCode: null }).display],
    [{ exitCode: 0, durationMs: null, processId: null }, { exitCode: 1, durationMs: null, processId: null }, { exitCode: null, durationMs: null, processId: null }], 'a command\'s result gives its exit code, null when Codex gives none, for the page to say it succeeded only for 0');
  });

  await section('the reasoning summary as Codex streams it', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    const p = (more) => ({ threadId: 'th', turnId: 't1', itemId: 'r1', ...more });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: { type: 'reasoning', id: 'r1', summary: [], content: [] } });
    m.handle('item/reasoning/summaryPartAdded', p({ summaryIndex: 0 }));
    for (const d of ['**Looking at', ' the budget**']) m.handle('item/reasoning/summaryTextDelta', p({ delta: d, summaryIndex: 0 }));
    m.handle('item/reasoning/summaryPartAdded', p({ summaryIndex: 1 }));
    for (const d of ['The rules live ', 'in budgets.py.']) m.handle('item/reasoning/summaryTextDelta', p({ delta: d, summaryIndex: 1 }));
    const item = { type: 'reasoning', id: 'r1', summary: ['**Looking at the budget**', 'The rules live in budgets.py.'], content: [] };
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item });
    const live = got.filter((e) => e.type === 'reasoning').map((e) => e.delta).join('');
    const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: [item] }] }).filter((e) => e.type === 'reasoning').map((e) => e.delta).join('');
    eq([live, live === replay], ['**Looking at the budget**\n\nThe rules live in budgets.py.', true],
      'the summary streams onto the reasoning row part by part, with the text the conversation shows when it is opened again');
  });

  await section('streamed reasoning carries the time its item started', async () => {
    const got = [];
    let clock = 1000;
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => clock });
    const p = (more) => ({ threadId: 'th', turnId: 't1', itemId: 'r2', ...more });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('item/started', { threadId: 'th', turnId: 't1', startedAtMs: 2000, item: { type: 'reasoning', id: 'r2', summary: [], content: [] } });
    clock = 3000;
    m.handle('item/reasoning/summaryPartAdded', p({ summaryIndex: 0 }));
    m.handle('item/reasoning/summaryTextDelta', p({ delta: 'Checking the totals', summaryIndex: 0 }));
    clock = 4000;
    m.handle('item/reasoning/summaryPartAdded', p({ summaryIndex: 1 }));
    m.handle('item/reasoning/summaryTextDelta', p({ delta: 'They add up.', summaryIndex: 1 }));
    m.handle('item/completed', { threadId: 'th', turnId: 't1', completedAtMs: 5000, item: { type: 'reasoning', id: 'r2', summary: ['Checking the totals', 'They add up.'], content: [] } });
    clock = 6000;
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: { type: 'reasoning', id: 'r3', summary: [], content: [] } });
    clock = 7000;
    m.handle('item/reasoning/textDelta', { threadId: 'th', turnId: 't1', itemId: 'r3', delta: 'raw words' });
    const ats = got.filter((e) => e.type === 'reasoning').map((e) => [e.delta, e.at]);
    eq(ats, [['Checking the totals', 2000], ['\n\n', 2000], ['They add up.', 2000], ['raw words', 6000]],
      'each streamed piece of a reasoning row, the break between its parts included, has the time the item started, so a reload puts the row where it began');
  });

  await section('the prompt Codex wrote for a review, live and replayed', async () => {
    const prompt = 'Review the current code changes (staged, unstaged, and untracked files) and provide prioritized findings.';
    const asked = { type: 'userMessage', id: 'ru', content: [{ type: 'text', text: prompt, text_elements: [] }] };
    const entered = { type: 'enteredReviewMode', id: 'rv1', review: 'current changes' };
    const exited = { type: 'exitedReviewMode', id: 'rv2', review: 'Looks fine.' };
    const reply = { type: 'agentMessage', id: 'ra', text: 'Looks fine.' };
    const rows = (evs) => evs.filter((e) => e.type === 'other').map((e) => [e.kind, e.id, e.status, e.text || '']);
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    const n = (method, turnId, item) => m.handle(method, { threadId: 'th', turnId, item });
    m.handle('turn/started', { threadId: 'th', turn: { id: 'tr', rootTurnId: 'tr', items: [], status: 'inProgress' } });
    n('item/completed', 'tr', { type: 'userMessage', id: 'mine', content: [{ type: 'text', text: 'Please review', text_elements: [] }] });
    n('item/started', 'tr', entered);
    n('item/completed', 'tr', entered);
    /* Codex gives the items of the review's own turn with the id of the turn that asked for the review. */
    m.handle('turn/started', { threadId: 'th', turn: { id: 'ti', rootTurnId: 'tr', items: [], status: 'inProgress' } });
    n('item/started', 'tr', asked);
    n('item/completed', 'tr', asked);
    n('item/completed', 'tr', { type: 'userMessage', id: 'steer', content: [{ type: 'text', text: 'Also look at tests', text_elements: [] }] });
    n('item/completed', 'tr', exited);
    n('item/completed', 'tr', reply);
    eq(rows(got), [['enteredReviewMode', 'review:rv1', 'running', ''], ['enteredReviewMode', 'review:rv1', 'running', prompt], ['exitedReviewMode', 'review:rv1', 'done', prompt]],
      'live, the review\'s row gets the prompt of the review\'s own turn as its text when it comes, and keeps it when the review ends; the user\'s own messages are not taken for it');
    const played = mapper.historyEvents({ id: 'th', turns: [{ id: 'ti', rootTurnId: 'tr', status: 'interrupted', items: [asked] },
      { id: 'tr', rootTurnId: 'tr', status: 'completed', items: [entered, exited, reply] }] });
    eq([rows(played), played.filter((e) => e.type === 'userMessage').length], [[['enteredReviewMode', 'review:rv1', 'running', prompt], ['exitedReviewMode', 'review:rv1', 'done', prompt]], 0],
      'a replayed review\'s row has the same text from its start, and the prompt is not a message of the user\'s');
  });

  await section('the files a turn changed, live and replayed', async () => {
    const live = native.createTracker().notice('turn/diff/updated', { threadId: 'th', turnId: 't1', diff: [
      'diff --git a/README.md b/README.md', 'index 9801e49..0a520f3', '--- a/README.md', '+++ b/README.md', '@@ -1,4 +1,4 @@', '-# expense-tracker', '+# Expense tracker', ' ',
      'diff --git a/notes.txt b/notes.txt', 'new file mode 100644', 'index 0000000..814f4a4', '--- /dev/null', '+++ b/notes.txt', '@@ -0,0 +1,2 @@', '+one', '+two',
      'diff --git a/old.txt b/old.txt', 'deleted file mode 100644', '--- a/old.txt', '+++ /dev/null', '@@ -1 +0,0 @@', '--- a dashed line', ''].join('\n') }, 9)[0];
    eq([live.kind, live.id, live.title, live.detail.files], ['turn/diff/updated', 'diff:t1', 'Changed 3 files (+3 -2)', [
      { path: 'README.md', kind: 'update', added: 1, removed: 1 }, { path: 'notes.txt', kind: 'add', added: 2, removed: 0 }, { path: 'old.txt', kind: 'delete', added: 0, removed: 1 }]],
    'the live row names each file the turn changed, whether it was added, deleted or changed, and its lines added and removed');
    const evs = mapper.historyEvents({ id: 'th', cwd: '/w', turns: [F.TURNS[1]] });
    const row = evs.find((e) => e.type === 'other');
    eq([row && row.kind, row && row.id, row && row.title, row && row.status, row && row.at, row && row.detail.files], ['turn/diff/updated', 'diff:turn-b', 'Changed 3 files (+3 -2)', 'done', 1797000110000, [
      { path: 'notes/todo.txt', kind: 'add', added: 2, removed: 0 }, { path: 'old.txt', kind: 'delete', added: 0, removed: 1 }, { path: 'new.txt', kind: 'update', added: 1, removed: 1 }]],
    'a replayed turn gives the same row from the file changes Codex applied, a declined one left out, paths in the folder relative to it');
    eq(native.diffFiles(row ? row.text : ''), row ? row.detail.files : null, 'and its text is a diff that reads back as those files');
    eq(shape(evs).slice(0, 5), ['turnStart', 'user Add notes', 'apply_patch', 'turn/diff/updated', 'apply_patch'], 'the row comes after the turn\'s first applied change, as it does live');
    eq(mapper.historyEvents({ id: 'th', cwd: '/w', turns: [{ id: 't9', status: 'completed', items: [F.TURNS[1].items[2]] }] }).filter((e) => e.type === 'other'), [],
      'a turn whose only change was declined has no such row');
  });

  await section('plan updates in a replay', async () => {
    const evs = mapper.historyEvents({ id: F.REPLAY, cwd: '/w', path: rollout, turns: F.TURNS });
    eq(shape(evs), ['turnStart', 'user Fix the total', 'plan ip', 'reasoning', 'shell', 'apply_patch', 'turn/diff/updated', 'plan ci', 'text', 'turnEnd',
      'turnStart', 'plan p', 'user Add notes', 'apply_patch', 'turn/diff/updated', 'apply_patch', 'apply_patch', 'read', 'docs_search', 'text', 'plan c', 'turnEnd'],
    'each plan update comes back after what it followed live, one with nothing before it at its turn\'s start and one whose predecessors are not there at its end; one of a turn the replay does not have is left out');
    const first = evs.find((e) => e.type === 'toolCall' && e.name === 'todowrite');
    const result = evs.find((e) => e.type === 'toolResult' && first && e.id === first.id);
    eq([first && first.input, first && first.at, result && result.content], [{ todos: [{ content: 'Step 1', status: 'in_progress' }, { content: 'Step 2', status: 'pending' }] },
      Date.parse(at(2)), 'Plan p0'], 'an update gives its steps and states as the live one does, at the time the rollout has, with its explanation as the result');
    eq(shape(mapper.historyEvents({ id: F.REPLAY, cwd: '/w', path: path.join(rolloutDir, 'gone.jsonl'), turns: F.TURNS })).filter((s) => s.startsWith('plan')), [],
      'without its rollout a replay has no plan updates');
  });

  const log = path.join(tmp('codex-items-log'), 'requests.jsonl');
  const home = tmp('codex-items-home');
  fs.writeFileSync(path.join(home, 'session_index.jsonl'), [
    { id: F.NAMELESS, thread_name: 'An older name', updated_at: '2026-12-01T00:00:00Z' },
    { id: F.NAMELESS, thread_name: 'Parser cleanup', updated_at: '2026-12-02T00:00:00Z' },
    { id: F.OWN, thread_name: 'Not this one', updated_at: '2026-12-02T00:00:00Z' },
    { id: F.SUB, thread_name: 'Not the nickname', updated_at: '2026-12-02T00:00:00Z' },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const engine = createEngine({ log: () => {}, storageDir: tmp('codex-items-storage'),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, CODEX_HOME: home, FAKE_CODEX_ITEMS_ROLLOUT: rollout } }] });
  try {
    await section('names from Codex\'s session index', async () => {
      const rows = await engine.listSessions({});
      const title = (id) => (rows.find((r) => r.id === id) || {}).title;
      eq([title(F.NAMELESS), title(F.OWN), title(F.SUB)], ['Parser cleanup', 'Own name', 'scout'],
        'a row Codex gives no name is titled by the index\'s last name for it; a name Codex gives wins, and a sub-agent keeps its nickname');
      const named = (id) => { const r = rows.find((x) => x.id === id) || {}; return [r.named, r.namedAt]; };
      const at = Date.parse('2026-12-02T00:00:00Z');
      eq([named(F.NAMELESS), named(F.OWN), named(F.SUB)], [[true, at], [true, at], [undefined, at]],
        'each row says whether Codex has named it, by its own name or the index\'s, and when the index last named it, which is when Codex did');
      const conv = await engine.session(F.NAMELESS);
      eq(conv.title, 'Parser cleanup', 'so is the conversation opened, whose title the tab shows');
      conv.dispose();
    });

    await section('a replay read a page of turns at a time', async () => {
      const conv = await engine.session(F.REPLAY);
      const evs = await conv.history();
      eq(shape(evs).filter((s) => s.startsWith('plan') || s === 'turnStart' || s === 'turn/diff/updated'),
        ['turnStart', 'plan ip', 'turn/diff/updated', 'plan ci', 'turnStart', 'plan p', 'turn/diff/updated', 'plan c'],
        'the plan updates and the turns\' changes come back when the conversation\'s turns are read a page at a time');
      const shell = evs.find((e) => e.type === 'toolCall' && e.name === 'shell');
      eq(shell && shell.input.commandActions, [{ type: 'read', command: 'cat report.py', name: 'report.py', path: '/w/report.py' }], 'and a replayed command says what Codex read it as');
      const named = evs.find((e) => e.type === 'toolCall' && e.id === 'mc1');
      eq(named && named.mcp, { server: 'docs', tool: 'search', serverTitle: 'Docs', toolTitle: 'Search the docs', invoking: 'Searching the docs', invoked: 'Searched the docs' },
        'and a replayed MCP call is named as Codex lists its tool');
      const ran = evs.find((e) => e.type === 'toolResult' && e.id === 'c1');
      eq(ran && ran.display, { exitCode: 0, durationMs: 3, processId: null }, 'and a replayed command\'s result gives its exit code');
      conv.dispose();
      eq(shape(await engine.readHistory(F.REPLAY)).filter((s) => s.startsWith('plan')), ['plan ip', 'plan ci', 'plan p', 'plan c'],
        'a conversation read without opening it, as for a tab another process holds, has them too');
    });

    await section('a live turn\'s commands and MCP calls', async () => {
      const items = require(path.join(dir, 'items.js'));
      const conv = await engine.createSession('/w');
      const evs = [];
      conv.on((ev) => evs.push(ev));
      await items.waitMcpNames(conv._server);
      await conv.send('items');
      const call = (id) => evs.find((e) => e.type === 'toolCall' && e.id === id) || {};
      eq([call('lc1').input && call('lc1').input.commandActions, call('li1').input], [[{ type: 'search', command: 'rg -n total src', path: 'src', query: 'total' }], { path: '/w/chart.png' }],
        'a live command says what Codex read it as, and an image view gives its path');
      eq(['lm1', 'lm2', 'lm3', 'lm4'].map((id) => call(id).mcp), [{ server: 'docs', tool: 'search', serverTitle: 'Docs', toolTitle: 'Search the docs', invoking: 'Searching the docs', invoked: 'Searched the docs' },
        { server: 'docs', tool: 'raw', serverTitle: 'Docs', toolTitle: 'Raw access' }, { server: 'work_plan', tool: 'set_row', serverTitle: 'Work Plan', toolTitle: 'Set row' },
        { server: 'codex_apps', tool: 'create_issue', serverTitle: 'Linear', toolTitle: 'Create issue' }],
      'live MCP calls are named the same way, one made through an app by the app');
      const res = evs.find((e) => e.type === 'toolResult' && e.id === 'lc1');
      eq(res && res.display, { exitCode: 0, durationMs: 1, processId: null }, 'and a live command\'s result gives its exit code');
      const lists = () => readJsonLines(log)
        .filter((r) => r.method === 'mcpServerStatus/list' && r.params.threadId === conv.id);
      for (let i = 0; i < 300 && lists().length < 2; i++) await wait(10);
      eq([lists().length >= 2, lists()[0] && lists()[0].params.detail], [true, 'toolsAndAuthOnly'],
        'the names are read for the conversation when it opens, and again when Codex says one of its servers is ready');
      conv.dispose();
    });
  } finally {
    await engine.dispose();
  }
};
