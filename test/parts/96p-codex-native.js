// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex has that Claude Code has no counterpart for reaches the chat page as Codex means it
 * (src/engines/codex/native.js and the mapper): an item or turn-level notification the engine has no handling of is
 * still a row, a review is one row from start to end, a proposed plan, raw reasoning beside its summary, the turn's
 * diff, hooks and auto-reviews worth a row; a turn Codex began on its own is marked so, live and in a replay; and a
 * command approval offers the choices Codex lists, its rules among them.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const native = require(path.join(dir, 'native.js'));
  const { createConversation } = require(path.join(dir, 'conversation.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const until = async (fn) => { for (let i = 0; i < 300 && !fn(); i++) await wait(10); return fn(); };
  const others = (evs) => evs.filter((e) => e.type === 'other').map((e) => [e.kind, e.id, e.status, e.title]);

  await section('items the engine has no handling of', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    const wt = { type: 'worktreeInit', id: 'w1', status: 'inProgress', message: 'Preparing a worktree\nfor the turn' };
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: wt, startedAtMs: 7 });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { ...wt, status: 'completed' }, completedAtMs: 9 });
    eq(others(got), [['worktreeInit', 'worktreeInit:w1', 'running', 'Worktree init: Preparing a worktree'], ['worktreeInit', 'worktreeInit:w1', 'done', 'Worktree init: Preparing a worktree']],
      'an item type the engine does not know is a row naming the type and its text, running and then done under one id');
    const last = got.filter((e) => e.type === 'other').pop() || {};
    eq([last.at, last.text, last.detail && last.detail.type], [9, 'Preparing a worktree\nfor the turn', 'worktreeInit'], 'opening it shows the text and Codex\'s item');

    got.length = 0;
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'functionCallOutput', id: 'f1', name: 'notify', namespace: 'automation', output: JSON.stringify({ message: 'Build finished' }) } });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'functionCallOutput', id: 'f2', name: 'update_plan', namespace: null, output: 'Plan updated' } });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'plan', id: 'p1', text: '# Plan\n1. Read\n2. Fix' } });
    eq(got.map((e) => [e.kind, e.title, e.text]), [['functionCallOutput', 'automation_notify: Build finished', 'Build finished'], ['plan', 'Proposed plan', '# Plan\n1. Read\n2. Fix']],
      'a function call\'s output is a row with the message it carries, update_plan\'s is not, since the plan shows, and a proposed plan is a row with its text');

    got.length = 0;
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'agentMessage', id: 'a1', text: 'Which one?', questions: [{ title: 'Which branch?', options: ['main', 'dev'] }] } });
    eq(got.map((e) => [e.type, e.delta || e.title, e.text]), [['text', 'Which one?', undefined], ['textEnd', undefined, undefined], ['other', 'Codex asks: Which branch?', 'Which branch?\n- main\n- dev']],
      'an agent message\'s questions for the user come as a row after its text');
  });

  await section('a review', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5, solicited: () => true });
    m.handle('item/started', { threadId: 'th', turnId: 'outer', item: { type: 'enteredReviewMode', id: 'e1', review: 'current changes' } });
    m.handle('item/completed', { threadId: 'th', turnId: 'outer', item: { type: 'enteredReviewMode', id: 'e1', review: 'current changes' } });
    m.handle('turn/started', { threadId: 'th', turn: { id: 'inner', rootTurnId: 'outer' } });
    m.handle('item/completed', { threadId: 'th', turnId: 'inner', item: { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Review the current code changes' }] } });
    m.handle('item/completed', { threadId: 'th', turnId: 'inner', item: { type: 'exitedReviewMode', id: 'x1', review: '- [P1] add subtracts' } });
    m.handle('item/completed', { threadId: 'th', turnId: 'inner', item: { type: 'agentMessage', id: 'r1', text: '- [P1] add subtracts' } });
    m.handle('turn/completed', { threadId: 'th', turn: { id: 'outer', status: 'completed' } });
    eq(got.map((e) => (e.type === 'other' ? [e.kind, e.id, e.status, e.title, e.text || ''] : [e.type, e.unsolicited === true])),
      [['enteredReviewMode', 'review:e1', 'running', 'Code review: current changes', ''], ['turnStart', false],
        ['enteredReviewMode', 'review:e1', 'running', 'Code review: current changes', 'Review the current code changes'],
        ['exitedReviewMode', 'review:e1', 'done', 'Code review: current changes', 'Review the current code changes'], ['text', false], ['textEnd', false], ['turnEnd', false]],
      'a review is one row, running from its start to its end, though Codex gives the two different ids, with the prompt Codex wrote for it as its text once that comes; its findings are the reply');
  });

  await section('reasoning', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    m.handle('item/reasoning/summaryTextDelta', { threadId: 'th', turnId: 't1', itemId: 'r1', delta: 'Looking at the file.' });
    m.handle('item/reasoning/textDelta', { threadId: 'th', turnId: 't1', itemId: 'r1', delta: 'raw step one' });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'reasoning', id: 'r1', summary: ['Looking at the file.'], content: ['raw step one'] } });
    m.handle('item/reasoning/textDelta', { threadId: 'th', turnId: 't1', itemId: 'r2', delta: 'only raw' });
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { type: 'reasoning', id: 'r2', summary: [], content: ['only raw'] } });
    eq(got.filter((e) => e.type !== 'turnStart').map((e) => [e.type, e.delta || e.title, e.text]),
      [['reasoning', 'Looking at the file.', undefined], ['other', 'Raw reasoning', 'raw step one'], ['reasoning', 'only raw', undefined]],
      'the summary is the reasoning and the model\'s own text a row beside it; a model that gives only its own text has that as the reasoning');
  });

  await section('turn-level notifications', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    const diff = 'diff --git a/note.txt b/note.txt\nnew file mode 100644\n--- /dev/null\n+++ b/note.txt\n@@ -0,0 +1 @@\n+hi\n';
    m.handle('turn/diff/updated', { threadId: 'th', turnId: 't1', diff });
    m.handle('turn/diff/updated', { threadId: 'th', turnId: 't1', diff });
    m.handle('turn/diff/updated', { threadId: 'th', turnId: 't1', diff: `${diff}diff --git a/b.js b/b.js\n--- a/b.js\n+++ b/b.js\n@@ -1 +1 @@\n-x\n+y\n` });
    eq(others(got), [['turn/diff/updated', 'diff:t1', 'done', 'Changed note.txt (+1 -0)'], ['turn/diff/updated', 'diff:t1', 'done', 'Changed 2 files (+2 -1)']],
      'the turn\'s diff is one row that follows it, and the same diff again adds nothing');
    eq((got.filter((e) => e.type === 'other').pop() || {}).detail, { files: [{ path: 'note.txt', kind: 'add', added: 1, removed: 0 }, { path: 'b.js', kind: 'update', added: 1, removed: 1 }] }, 'with each file\'s kind and lines added and removed');

    got.length = 0;
    const run = (over) => ({ id: 'run-1', eventName: 'userPromptSubmit', status: 'completed', entries: [], sourcePath: '/h/hooks.json', ...over });
    m.handle('hook/started', { threadId: 'th', turnId: 't1', run: run({ status: 'running' }) });
    m.handle('hook/completed', { threadId: 'th', turnId: 't1', run: run({ entries: [{ kind: 'context', text: 'The time is noon.' }] }) });
    m.handle('hook/completed', { threadId: 'th', turnId: 't1', run: run({ id: 'run-2', eventName: 'preToolUse', status: 'blocked', entries: [{ kind: 'stop', text: 'rm is not allowed' }] }) });
    m.handle('warning', { threadId: 'th', message: 'clamping a hook timeout to 3s' });
    m.handle('warning', { threadId: 'th', message: 'clamping a hook timeout to 3s' });
    m.handle('mcpServer/startupStatus/updated', { threadId: 'th', name: 'docs', status: 'starting' });
    m.handle('mcpServer/startupStatus/updated', { threadId: 'th', name: 'docs', status: 'failed', error: 'spawn docs ENOENT' });
    eq(others(got), [['hook/completed', 'hook:run-2', 'failed', 'PreToolUse hook blocked: rm is not allowed']],
      'a hook that only adds context gives no row and one that blocks does; a warning Codex sends about the conversation and an MCP server starting or failing to start are no row, as on Codex\'s page');

    got.length = 0;
    m.handle('hook/completed', { threadId: 'th', turnId: 't1', run: run({ id: 'run-3', status: 'blocked', entries: [{ kind: 'context', text: 'do not inject' }, { kind: 'feedback', text: 'The prompt names a secret.' }] }) });
    m.handle('hook/completed', { threadId: 'th', turnId: 't1', run: run({ id: 'run-4', status: 'blocked', entries: [] }) });
    eq(others(got), [['promptBlocked', 'hook:run-3', 'failed', 'A UserPromptSubmit hook blocked this message: The prompt names a secret.'],
      ['promptBlocked', 'hook:run-4', 'failed', 'A UserPromptSubmit hook blocked this message.']],
      'a message blocked by a UserPromptSubmit hook gets the same row as in a Claude Code conversation, with the run\'s feedback as its reason, not the context the hook would have added');
    eq((got[0] || {}).detail, { reason: 'The prompt names a secret.', sourcePath: '/h/hooks.json' }, 'with the reason and where the hook is set up');

    got.length = 0;
    m.handle('item/autoApprovalReview/started', { threadId: 'th', turnId: 't1', reviewId: 'rv1', action: { type: 'command', command: 'curl example.com', cwd: '/w', source: 'shell' }, review: { status: 'inProgress' } });
    m.handle('item/autoApprovalReview/completed', { threadId: 'th', turnId: 't1', reviewId: 'rv1', action: { type: 'command', command: 'curl example.com', cwd: '/w', source: 'shell' },
      review: { status: 'denied', riskLevel: 'high', rationale: 'Sends data out' }, decisionSource: 'agent' });
    m.handle('model/rerouted', { threadId: 'th', turnId: 't1', fromModel: 'gpt-a', toModel: 'gpt-b', reason: 'highRiskCyberActivity' });
    m.handle('turn/novel/updated', { threadId: 'th', turnId: 't1', value: 3 });
    m.handle('item/novel/delta', { threadId: 'th', turnId: 't1', delta: 'x' });
    m.handle('thread/goal/updated', { threadId: 'th', turnId: 't1', goal: {} });
    m.handle('item/mcpToolCall/progress', { threadId: 'th', turnId: 't1', itemId: 'm1', message: '50%' });
    eq(others(got), [['item/autoApprovalReview/started', 'autoReview:rv1', 'running', 'Auto-reviewing'],
      ['item/autoApprovalReview/completed', 'autoReview:rv1', 'failed', 'Command declined by auto-review: curl example.com'],
      ['model/rerouted', 'rerouted:t1', 'done', 'Your request was routed to GPT-b.'], ['turn/novel/updated', 'turn/novel/updated:t1', undefined, 'Turn novel updated']],
      'an auto-review of an approval is one row ending in its outcome, a rerouted model is a row, and a turn-level notification nobody knows is a row with its method; deltas, progress and what other parts handle are not');
  });

  /* Codex 0.180.0 follows an MCP call that returned a task until the task ends, sending item/mcpToolCall/progress with
     the newest status message (codex-rs/app-server/README.md "MCP task progress"). */
  await section('the progress of an MCP call', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    const call = (id) => ({ type: 'mcpToolCall', id, server: 'warehouse', tool: 'query', arguments: {}, status: 'inProgress', result: null, error: null, durationMs: null });
    const progress = (itemId, message) => m.handle('item/mcpToolCall/progress', { threadId: 'th', turnId: 't1', itemId, message });
    const shown = () => got.filter((e) => e.type === 'toolProgress').map((e) => [e.id, e.message]);
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    progress('q1', 'Before the call started');
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: call('q1'), startedAtMs: 6 });
    progress('q1', 'Queued');
    progress('q1', 'Queued');
    progress('q1', '   ');
    progress('q1', 'Scanning 12\nof 30\tpartitions \u001b[1mnow\u001b[0m');
    progress('nobody', 'A call this turn did not start');
    eq(shown(), [['q1', 'Queued'], ['q1', 'Scanning 12 of 30 partitions now']],
      'each new status of a call that runs is a toolProgress event for that call, on one line without terminal codes; a repeat, one with no words and one for a call not running give none');
    eq([others(got), (got.find((e) => e.type === 'toolProgress') || {}).at], [[], 5], 'it is no row of its own, and has the time it came');
    m.handle('item/completed', { threadId: 'th', turnId: 't1', item: { ...call('q1'), status: 'completed', result: { content: [{ type: 'text', text: '42' }] }, durationMs: 9 }, completedAtMs: 9 });
    progress('q1', 'After its result');
    eq([shown().length, got.filter((e) => e.type === 'toolResult' && e.id === 'q1').length], [2, 1], 'once its result came, a progress for it gives nothing');

    got.length = 0;
    m.handle('item/started', { threadId: 'th', turnId: 't1', item: call('q2'), startedAtMs: 10 });
    progress('q2', 'x'.repeat(40000));
    const long = (got.find((e) => e.type === 'toolProgress') || {}).message || '';
    eq([long.length < 40000, long.endsWith('…')], [true, true], 'a status too long for a row is cut short');
    m.handle('turn/completed', { threadId: 'th', turn: { id: 't1', status: 'interrupted', items: [] } });
    progress('q2', 'After the turn ended');
    eq(shown().length, 1, 'once the turn ended, a progress for a call it left without a result gives nothing');

    const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: [{ ...call('q1'), status: 'completed', result: { content: [] } }] }] });
    eq([replay.filter((e) => e.type === 'toolProgress').length, replay.filter((e) => e.type === 'toolResult').length], [0, 1],
      'a replay gives none: Codex keeps no progress with the call');
  });

  await section('the replay', async () => {
    const replay = mapper.historyEvents({ id: 'th', turns: [
      { id: 'ta', status: 'completed', items: [
        { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'Go' }] },
        { type: 'reasoning', id: 'r1', summary: ['Thinking.'], content: ['raw'] },
        { type: 'worktreeInit', id: 'w1', message: 'Prepared' },
        { type: 'agentMessage', id: 'a1', text: 'Done.' }] },
      { id: 'tb', status: 'completed', items: [{ type: 'agentMessage', id: 'a2', text: 'Still on the goal.' }] },
      { id: 'inner', rootTurnId: 'outer', status: 'interrupted', items: [
        { type: 'userMessage', id: 'u2', content: [{ type: 'text', text: 'Review the current code changes' }] },
        { type: 'reasoning', id: 'r2', summary: ['Reading the diff.'], content: [] }] },
      { id: 'outer', rootTurnId: 'outer', status: 'completed', items: [
        { type: 'enteredReviewMode', id: 'e1', review: 'current changes' },
        { type: 'exitedReviewMode', id: 'x1', review: '- [P1] add subtracts' },
        { type: 'agentMessage', id: 'a3', text: '- [P1] add subtracts' }] },
    ] });
    eq(replay.map((e) => (e.type === 'turnStart' ? `turnStart:${e.turnId}${e.unsolicited ? ':unsolicited' : ''}` : e.type === 'other' ? `other:${e.kind}:${e.status}`
      : e.type === 'turnEnd' ? `turnEnd:${e.turnId}:${e.reason}` : e.type)),
    ['turnStart:ta', 'userMessage', 'reasoning', 'other:reasoning:done', 'other:worktreeInit:done', 'text', 'turnEnd:ta:endTurn',
      'turnStart:tb:unsolicited', 'text', 'turnEnd:tb:endTurn',
      'turnStart:outer', 'other:enteredReviewMode:running', 'reasoning', 'other:exitedReviewMode:done', 'text', 'turnEnd:outer:endTurn'],
    'a replay has the same rows; a turn with no user message is one Codex began itself; a review\'s own turn, which Codex keeps before the turn that asked for it and ends as interrupted, replays inside that one without the prompt Codex wrote for it');
  });

  await section('a turn Codex begins itself', async () => {
    const asked = [];
    let answer = null;
    const server = { exited: false, request: (method, params) => { asked.push(method); return new Promise((resolve) => { answer = resolve; }); } };
    const conv = createConversation({ server, thread: { id: 'th', cwd: '/w' }, model: 'gpt-test' });
    const events = [];
    conv.on((ev) => events.push(ev));
    const n = (method, params) => conv._onNotification(method, { threadId: 'th', ...params });
    const starts = () => events.filter((e) => e.type === 'turnStart').map((e) => [e.turnId, e.unsolicited === true]);

    const first = conv.send('one');
    await until(() => answer);
    answer({ turn: { id: 't1' } });
    await wait(0);
    n('turn/started', { turn: { id: 't1' } });
    n('turn/completed', { turn: { id: 't1', status: 'completed' } });
    await first;

    answer = null;
    const second = conv.send('two');
    await until(() => answer);
    n('turn/started', { turn: { id: 't2' } });
    answer({ turn: { id: 't2' } });
    n('turn/completed', { turn: { id: 't2', status: 'completed' } });
    await second;

    n('turn/started', { turn: { id: 'g1' } });
    n('turn/completed', { turn: { id: 'g1', status: 'completed' } });

    answer = null;
    conv.send('/compact');
    await until(() => answer);
    answer({});
    await wait(0);
    n('turn/started', { turn: { id: 'c1' } });
    n('turn/completed', { turn: { id: 'c1', status: 'completed' } });
    n('turn/started', { turn: { id: 'g2' } });
    eq(starts(), [['t1', false], ['t2', false], ['g1', true], ['c1', false], ['g2', true]],
      'a turn this conversation asked for is not marked, whichever comes first, Codex\'s answer or its notice, and a compaction is asked for too; a turn Codex starts with nothing asked, as for an active goal, is marked unsolicited');
    conv.dispose();
  });

  await section('approval choices', async () => {
    const server = { exited: false, request: async () => ({}) };
    const conv = createConversation({ server, thread: { id: 'th', cwd: '/w' } });
    const events = [];
    conv.on((ev) => events.push(ev));
    const asking = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: 'th', turnId: 't1', itemId: 'c1', command: 'npm test', cwd: '/w/app',
      proposedExecpolicyAmendment: ['npm', 'test'], availableDecisions: ['accept', 'acceptForSession', { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['npm', 'test'] } }, 'cancel'] }, 7);
    const req = (events.find((e) => e.type === 'permission') || {}).request || {};
    eq([(req.choices || []).map((c) => [c.id, c.label]), req.cwd],
      [[['accept', 'Allow once'], ['acceptWithExecpolicyAmendment', 'Allow similar commands'], ['decline', 'Deny'], ['cancel', 'Deny and stop the turn']], '/w/app'],
      'a command approval offers the answers Codex\'s panel offers for a command, whatever Codex lists, in the words of that panel, the rule it proposes among them, and names the folder the command runs in');
    eq(conv.respondPermission('7', 'acceptWithExecpolicyAmendment'), true, 'a choice\'s id answers it');
    eq(await asking, { decision: { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['npm', 'test'] } } }, 'and Codex is sent that choice\'s decision');
    eq(events.filter((e) => e.type === 'permissionSettled').map((e) => [e.decision, e.choice]), [['allowSession', 'acceptWithExecpolicyAmendment']],
      'it settles as the closest of the common decisions, naming the choice');

    events.length = 0;
    const network = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: 'th', turnId: 't1', itemId: 'c2', command: 'curl example.com',
      networkApprovalContext: { host: 'example.com', protocol: 'https' }, proposedNetworkPolicyAmendments: [{ action: 'allow', host: 'example.com' }] }, 8);
    const ids = (((events.find((e) => e.type === 'permission') || {}).request || {}).choices || []).map((c) => c.id);
    eq(ids, ['accept', 'acceptForSession', 'applyNetworkPolicyAmendment:allow:example.com', 'decline', 'cancel'], 'a network approval offers the rule Codex proposes as Always allow, among the answers Codex\'s panel offers for one');
    conv.respondPermission('8', 'cancel');
    eq(await network, { decision: 'cancel' }, 'and stopping the turn is one of them');

    events.length = 0;
    const plain = conv._onServerRequest('item/commandExecution/requestApproval', { threadId: 'th', turnId: 't1', itemId: 'c3', command: 'ls' }, 9);
    const bare = ((events.find((e) => e.type === 'permission') || {}).request || {});
    conv.respondPermission('9', 'allowOnce');
    eq([(bare.choices || []).map((c) => c.id), await plain], [['accept', 'decline', 'cancel'], { decision: 'accept' }],
      'an approval with neither offers Allow once, Deny and Deny and stop the turn, with no Allow this conversation, and a common decision still answers it');
    conv.dispose();
  });

  await section('the engine part', async () => {
    const features = require(path.join(dir, 'features.js'));
    eq(features.includes(native), true, 'it is one of the Codex engine\'s parts');
    const part = native.create({});
    part.onNotification('configWarning', { summary: 'Codex could not find bubblewrap on PATH', details: null }, 'Default');
    part.onNotification('configWarning', { summary: 'Codex could not find bubblewrap on PATH', details: null }, 'Default');
    part.onNotification('deprecationNotice', { summary: 'Full-history hydration is deprecated' }, 'Default');
    part.onNotification('warning', { threadId: 'th', message: 'about one conversation' }, 'Default');
    eq(part.status(), ['Codex config warning (Default): Codex could not find bubblewrap on PATH', 'Codex deprecation notice (Default): Full-history hydration is deprecated'],
      'what an app-server warns about itself goes to Show Status once each; a warning about one conversation stays in it');
  });

  /* ── against the stand-in ── */
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'native.js');
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra } }], env: process.env, storageDir: tmp('codex-native-store') });
  try {
    await section('a goal\'s next turn through the engine', async () => {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const events = [];
      conv.on((ev) => events.push(ev));
      await conv.send('goal');
      await until(() => events.filter((e) => e.type === 'turnEnd').length >= 2);
      /* The pending list a turn's end sends may come before or after this is read, so it is left out, as are the slash
         commands a turn changes (96u-codex-thread). */
      eq(events.filter((e) => e.type !== 'pending' && e.type !== 'commands').map((e) => (e.type === 'turnStart' ? `turnStart${e.unsolicited ? ':unsolicited' : ''}` : e.type === 'other' ? `other:${e.kind}:${e.status}` : e.type)),
        ['userMessage', 'turnStart', 'other:worktreeInit:running', 'other:worktreeInit:done', 'text', 'textEnd', 'turnEnd', 'turnStart:unsolicited', 'text', 'textEnd', 'turnEnd'],
        'an item of an unknown type reaches the page as a row, and the turn Codex starts after the message\'s turn ends is marked unsolicited');
      conv.dispose();
    });
  } finally {
    await engine.dispose();
  }
};
