// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine (src/engines/codex/): the line protocol, the mapping of Codex's events to the chat page's, the check
 * for a conversation another process holds, and whole conversations against a stand-in app-server
 * (test/fake-codex-app-server.js).
 */
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { readJsonLines } = require('../lib/jsonl');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, ok, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createRpc } = require(path.join(dir, 'rpc.js'));
  const mapper = require(path.join(dir, 'mapper.js'));
  const { heldLocks, lockHolders, holderKind, isHeldError, seesLocks, HOST_ENV } = require(path.join(dir, 'holders.js'));
  const { createConversation } = require(path.join(dir, 'conversation.js'));
  const codexConfig = require(path.join(dir, 'codex-config.js'));
  const { createEngine, modelInfoOf } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');

  /* ── the line protocol ── */
  {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    const sent = [];
    let buf = '';
    child.stdin.setEncoding('utf8');
    child.stdin.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { sent.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
    const notes = [];
    const rpc = createRpc(child, { onNotification: (m, p) => notes.push([m, p]), onRequest: async (m, p) => ({ decision: p.want }) });
    const a = rpc.request('thread/list', { limit: 1 });
    await wait(5);
    eq(sent[0], { id: 1, method: 'thread/list', params: { limit: 1 } }, 'a request goes out as one line with its id and no "jsonrpc" member');
    child.stdout.write('{"id":1,"result":{"da');
    child.stdout.write('ta":[]}}\n{"method":"turn/started","params":{"threadId":"t"}}\n{"id":7,"method":"item/commandExecution/requestApproval","params":{"want":"accept"}}\n');
    eq(await a, { data: [] }, 'its answer comes back however the line is split');
    await wait(5);
    eq([notes, sent[1]], [[['turn/started', { threadId: 't' }]], { id: 7, result: { decision: 'accept' } }],
      'a notification reaches its handler, and a request from the app-server is answered under the id it came with');
    const b = rpc.request('turn/start', {});
    child.emit('exit', 1, null);
    let err = null;
    try { await b; } catch (e) { err = e; }
    eq([!!err, err && /exited/.test(err.message), rpc.closed], [true, true, true], 'when the process exits, a pending request fails and the stream is closed');
  }

  /* ── events ── */
  {
    eq(mapper.toolCallOf({ type: 'commandExecution', id: 'c', command: 'ls', cwd: '/w' }), { id: 'c', name: 'shell', input: { command: 'ls', cwd: '/w' } },
      'a command execution becomes a shell call with the command and its folder');
    const patch = mapper.toolCallOf({ type: 'fileChange', id: 'f', changes: [{ path: '/w/a', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-x\n+y' }, { path: '/w/b', kind: { type: 'add' }, diff: 'new line' }] });
    eq([patch.name, patch.input.path, patch.input.patchText.split('\n')],
      ['apply_patch', '/w/a', ['*** Begin Patch', '*** Update File: /w/a', '@@ -1 +1 @@', '-x', '+y', '*** Add File: /w/b', '+new line', '*** End Patch']],
      'a file change is an apply_patch call whose patch text has each file\'s diff, with a + before each line of an added file');
    eq(mapper.todosOf([{ step: 'A', status: 'completed' }, { step: 'B', status: 'inProgress' }, { step: '', status: 'pending' }]),
      [{ content: 'A', status: 'completed' }, { content: 'B', status: 'in_progress' }], 'update_plan\'s steps become todowrite\'s list, empty steps left out');
    eq([mapper.errorOf({ message: 'too long', codexErrorInfo: 'contextWindowExceeded' }).kind, mapper.errorOf({ message: 'x', codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 502 } } }).kind,
      mapper.errorOf({ message: 'x', codexErrorInfo: 'unauthorized' }).kind, mapper.errorOf({ message: 'x', codexErrorInfo: 'somethingNew' }).kind],
    ['contextTooLong', 'unavailable', 'auth', 'unavailable'], 'each Codex error code maps to a chat page error kind, and an unknown code to unavailable');
    eq([mapper.applyUnifiedDiff('a\nb\nc', '@@ -1,2 +1,3 @@\n a\n+x\n b'), mapper.applyUnifiedDiff('a\nb', '@@ -1 +1 @@\n-z\n+y')], ['a\nx\nb\nc', null],
      'a diff\'s hunks are applied to the file, and a hunk that does not match gives null');
    eq([mapper.diffOfChange({ path: '/w/n', kind: { type: 'add' }, diff: '+one\n+two' }, () => null), mapper.diffOfChange({ path: '/w/g', kind: { type: 'update' }, diff: '@@ -1 +1 @@\n-x\n+y' }, () => { throw new Error('gone'); })],
      [{ path: '/w/n', before: '', after: 'one\ntwo' }, null], 'an added file\'s lines become the text after the change, and a file that cannot be read has no diff');
    const replay = mapper.historyEvents({ turns: [{ id: 't', status: 'completed', startedAt: 1797000000, completedAt: 1797000059, items: [
      { type: 'userMessage', id: 'u', content: [{ type: 'text', text: 'Why?' }] },
      { type: 'commandExecution', id: 'c', command: 'ls', status: 'completed', aggregatedOutput: 'a', exitCode: 0 },
      { type: 'agentMessage', id: 'a', text: 'Because.' },
      { type: 'commandExecution', id: 'd', command: 'pwd', status: 'completed', aggregatedOutput: '/w', exitCode: 0, startedAtMs: 1797000010000, completedAtMs: 1797000011000 },
    ] }] });
    eq(replay.map((e) => [e.type, e.at]), [['turnStart', 1797000000000], ['userMessage', 1797000000000], ['toolCall', 0], ['toolResult', 0], ['text', 0],
      ['toolCall', 1797000010000], ['toolResult', 1797000011000], ['turnEnd', 1797000059000]],
    'a replayed item without a recorded time gets 0, while a user message keeps its turn\'s start');
    const spawn = { type: 'collabAgentToolCall', id: 'sp', tool: 'spawnAgent', status: 'completed', senderThreadId: 'p', prompt: 'Read the tests\nand report',
      receiverThreadIds: ['k1', 'k2'], agentsStates: { k1: { status: 'running' }, k2: { status: 'errored', message: 'boom' } } };
    eq(mapper.subagentEventsOf(spawn), [
      { type: 'subagent', childId: 'k1', title: 'Read the tests', status: 'running', toolId: 'sp' },
      { type: 'subagent', childId: 'k2', title: 'Read the tests', status: 'failed', toolId: 'sp', error: 'boom' }],
    'a spawning call gives a subagent event per sub-agent, titled by its prompt\'s first line, with its state and the call as its tool');
    eq([mapper.subagentEventsOf({ type: 'collabAgentToolCall', id: 'w', tool: 'wait', receiverThreadIds: ['k1'], agentsStates: { k1: { status: 'completed' } } }),
      mapper.subagentEventsOf({ type: 'collabAgentToolCall', id: 'w2', tool: 'sendInput', receiverThreadIds: ['k1'], agentsStates: {} }),
      mapper.subagentEventsOf({ type: 'subAgentActivity', id: 'v', agentThreadId: 'k1', agentPath: '/root/explorer', kind: 'interrupted' })],
    [[{ type: 'subagent', childId: 'k1', title: '', status: 'done' }], [],
      [{ type: 'subagent', childId: 'k1', title: 'Explorer', status: 'interrupted' }]],
    'a later call on a sub-agent gives its state with no title, one with no state gives none, and a sub-agent activity gives its kind as the state');
    const live = [];
    const lm = mapper.createLiveMapper((e) => live.push(e), { now: () => 5 });
    lm.handle('item/completed', { threadId: 'p', turnId: 't', item: spawn });
    lm.handle('item/completed', { threadId: 'p', turnId: 't', item: { type: 'subAgentActivity', id: 'v2', agentThreadId: 'k1', agentPath: 'explorer', kind: 'completed' } });
    const kids = (evs) => evs.filter((e) => e.type === 'subagent').map((e) => [e.childId, e.status]);
    const played = mapper.historyEvents({ turns: [{ id: 't', status: 'completed', items: [spawn,
      { type: 'subAgentActivity', id: 'v2', agentThreadId: 'k1', agentPath: 'explorer', kind: 'completed' }] }] });
    eq([kids(live), kids(played)], [[['k1', 'running'], ['k2', 'failed'], ['k1', 'done']], [['k1', 'running'], ['k2', 'failed'], ['k1', 'done']]],
      'the sub-agent events come both live and in a replayed thread');
    const failed = mapper.toolResultOf({ type: 'commandExecution', id: 'c', command: 'false', status: 'failed', aggregatedOutput: 'boom', exitCode: 2 });
    eq(failed, { id: 'c', content: 'boom\nExit code 2', isError: true, display: { exitCode: 2, durationMs: null, processId: null } }, 'a failed command\'s result has its output and exit code and is marked as an error');
    const info = mapper.sessionInfoOf({ id: 'x', name: null, preview: 'First line\nsecond', cwd: '/w', createdAt: 1797000000, updatedAt: 1797000100, status: { type: 'active', activeFlags: ['waitingOnUserInput'] } });
    eq([info.title, info.createdAt, info.lastActiveAt, info.status, info.waitingFor], ['First line', 1797000000000, 1797000100000, 'waiting', { kind: 'question', tool: '' }],
      'a listed thread has the first line of its preview as title, its times in milliseconds, and the status waiting while a question to the user is open');
    const renamed = mapper.sessionInfoOf({ id: 'r', name: 'Panel pixel', preview: 'Why is the\npanel one pixel off?', cwd: '/w', createdAt: 1797000000, updatedAt: 1797000100, status: { type: 'idle' } });
    const long = mapper.sessionInfoOf({ id: 'l', name: 'Long', preview: 'x'.repeat(300), cwd: '/w', createdAt: 1797000000, updatedAt: 1797000100, status: { type: 'idle' } });
    eq([renamed.title, renamed.prompt, 'prompt' in info, long.prompt.length, long.prompt.endsWith('…')], ['Panel pixel', 'Why is the panel one pixel off?', false, 200, true],
      'a named thread also gives its first message as one line of at most 200 characters for the history list\'s search, and one titled by that message does not');
  }

  /* ── a conversation another process holds ── */
  {
    const text = '1: FLOCK  ADVISORY  WRITE 4242 103:02:777 0 EOF\n2: FLOCK  ADVISORY  WRITE 99 103:02:778 0 EOF\n2: -> FLOCK  ADVISORY  WRITE 55 103:02:777 0 EOF\n';
    eq([...heldLocks(text).entries()], [['259:2:777', [4242]], ['259:2:778', [99]]], 'held write locks are read by device and inode, and a line for a process waiting on a lock is skipped');
    const st = { dev: (259 << 8) | 2, ino: 777 };
    eq([lockHolders('A', { proc: '/p', readFile: () => text, stat: () => st }), lockHolders('A', { proc: '/p', readFile: () => text, stat: () => st, exclude: [4242] }),
      lockHolders('A', { proc: '/p', readFile: () => { throw new Error('no'); }, stat: () => st })],
    [[4242], [], null], 'the lock\'s holder is named, this window\'s own app-server is left out, and without a lock list the answer is unknown');
    eq([isHeldError(new Error('thread x already has an active writer')), isHeldError(new Error('other'))], [true, false], 'the app-server\'s refusal of a held conversation is recognised');
    const proc = tmp('codex-proc');
    const fakeProc = (pid, ppid, argv) => {
      fs.mkdirSync(path.join(proc, String(pid)), { recursive: true });
      fs.writeFileSync(path.join(proc, String(pid), 'cmdline'), `${argv.join('\0')}\0`);
      fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (x y) S ${ppid} 0 0`);
    };
    fakeProc(10, 1, ['/opt/code/code', '--type=extensionHost']);
    fakeProc(11, 10, ['/ext/bin/codex', 'app-server']);
    fakeProc(20, 1, ['/usr/bin/codex', 'exec', 'do it']);
    fakeProc(30, 1, ['bash']);
    fakeProc(31, 30, ['/usr/bin/codex']);
    eq([holderKind(11, { proc }), holderKind(20, { proc }), holderKind(31, { proc })], ['panel', 'exec', ''],
      'a holder under an editor\'s extension host is Codex\'s panel, `codex exec` is named, and the terminal interface gets no name of its own');
    /* This window's app-server started through a launcher: the launcher's pid is the one known, its child holds the lock. */
    fakeProc(40, 10, ['/usr/local/bin/codex', 'app-server']);
    fakeProc(41, 40, ['/opt/codex/bin/codex', 'app-server']);
    fs.writeFileSync(path.join(proc, 'locks'), '1: FLOCK  ADVISORY  WRITE 41 103:02:777 0 EOF\n3: FLOCK  ADVISORY  WRITE 11 103:02:777 0 EOF\n');
    eq([lockHolders('A', { proc, stat: () => st, exclude: [40] }), lockHolders('A', { proc, stat: () => st, exclude: [11] })], [[11], [41]],
      'a lock held by a child of this window\'s app-server is this window\'s own; one held by another app-server still counts');
    /* Holders under extension hosts: Agent Tower's app-servers carry the extension host that started them. */
    fakeProc(50, 1, ['/opt/code/code', '--type=extensionHost']);
    fakeProc(51, 50, ['/usr/bin/codex', 'app-server']);
    fakeProc(52, 10, ['/usr/bin/codex', 'app-server']);
    fakeProc(53, 50, ['/usr/bin/codex', 'app-server']);
    fs.writeFileSync(path.join(proc, '51', 'environ'), `PATH=/usr/bin\0${HOST_ENV}=50\0`);
    fs.writeFileSync(path.join(proc, '52', 'environ'), `${HOST_ENV}=10\0PATH=/usr/bin\0`);
    eq([holderKind(51, { proc, hostPid: 10 }), holderKind(51, { proc, hostPid: 50 }), holderKind(52, { proc, hostPid: 50 }), holderKind(53, { proc, hostPid: 10 }), holderKind(53, { proc, hostPid: 50 })],
      ['agentTower', 'agentTowerHere', 'agentTower', 'panel', 'panelHere'],
      'a holder Agent Tower started in another window is Agent Tower, not Codex\'s panel; one under an extension host without that mark is Codex\'s panel, in this window or another');
  }

  /* ── what a conversation answers to the app-server's requests ── */
  {
    const tid = '01a2cccc-0000-7000-8000-000000000001';
    const stub = createConversation({ server: { request: async () => ({}), pid: 1 }, thread: { id: tid, cwd: '/w' }, channel: 'Test', channels: () => ['Test'] });
    const command = stub._onServerRequest('execCommandApproval', { conversationId: tid, callId: 'x1', command: ['ls'], cwd: '/w', parsedCmd: [] }, 5);
    stub.respondPermission('5', 'deny');
    const patch = stub._onServerRequest('applyPatchApproval', { conversationId: tid, callId: 'x2', fileChanges: { '/w/a.txt': { type: 'add', content: 'a' } } }, 6);
    stub.respondPermission('6', 'cancel');
    const allowed = stub._onServerRequest('execCommandApproval', { conversationId: tid, callId: 'x3', command: ['ls'], cwd: '/w', parsedCmd: [] }, 7);
    stub.respondPermission('7', 'allowSession');
    eq([await command, await patch, await allowed], [{ decision: { denied: { rejection: 'The user denied this request.' } } }, { decision: 'abort' }, { decision: 'approved_for_session' }],
      'a denied approval of Codex\'s first protocol is its denied object with the text the model is told; stopping is abort, and an approval for the session is approved_for_session');
    eq(stub.runsUnasked(), null, 'a conversation Codex reported no approval policy for does not know whether it runs tools unasked');
    const unknown = await stub._onServerRequest('item/tool/call', { threadId: tid, turnId: 't', callId: 'x4', tool: 'lookup', arguments: {} }, 8).then(() => 'answered', (e) => e);
    eq(unknown && [unknown.code, unknown.message], [-32601, 'Method not found: item/tool/call'], 'a request the conversation does not know, such as a dynamic tool\'s call, is answered with method not found rather than a null result');
    stub.dispose();
  }

  /* ── whole turns against the stand-in ── */
  const log = path.join(tmp('codex-fake'), 'requests.jsonl');
  const held = '01a2eeee-0000-7000-8000-000000000009';
  const releasing = '01a2eeee-0000-7000-8000-00000000000a';
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_HELD: held, FAKE_CODEX_RELEASING: releasing } }],
    env: process.env,
    version: '9.9.9',
    openWaitMs: 3000,
  });
  const requests = () => readJsonLines(log);
  try {
    const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
    const events = [];
    conv.on((ev) => events.push(ev));
    eq([conv.engine, conv.getModel(), conv.cwd, conv.options().map((o) => [o.id, o.value, o.values.map((v) => v.value)])],
      ['codex', 'codex/gpt-test', '/w', [['effort', 'medium', ['low', 'medium', 'high']], ['mode', 'ask', ['ask', 'auto-review', 'full-access']]]],
      'a new conversation belongs to the engine and has its model and folder, with the model\'s effort levels and the modes as options');
    const init = requests()[0];
    eq([init.method, init.params.clientInfo.name, init.params.clientInfo.version], ['initialize', 'agent_tower', '9.9.9'], 'the app-server is initialised with Agent Tower as its client');

    const end = await conv.send('hello');
    eq(end && [end.type, end.reason], ['turnEnd', 'endTurn'], 'a message resolves with the end of its turn');
    /* The slash commands a turn changes (no /init while it runs, 96u-codex-thread) come as events of their own. */
    const kinds = events.filter((e) => e.type !== 'commands').map((e) => (e.type === 'toolCall' || e.type === 'toolResult' ? `${e.type}:${e.name || e.id}` : e.type));
    eq(kinds, ['userMessage', 'turnStart', 'reasoning', 'text', 'text', 'textEnd', 'toolCall:shell', 'toolResult:c1', 'toolCall:apply_patch', 'toolResult:f1', 'toolCall:todowrite', 'toolResult:plan:turn-2:1', 'usage', 'other', 'turnEnd'],
      'the page gets each event of the turn in order, streamed text is not repeated when its item completes, which ends it with a textEnd, and the change Codex gave no turn diff for is the turn\'s change row before its end');
    const changed = events.find((e) => e.type === 'other');
    eq(changed && [changed.kind, changed.title, changed.detail.files], ['turn/diff/updated', 'Changed a.txt (+1 -1)', [{ path: 'a.txt', kind: 'update', added: 1, removed: 1 }]],
      'that row names the file the turn changed, relative to the folder');
    const usage = events.find((e) => e.type === 'usage');
    eq([usage.input, usage.cacheRead, usage.contextUsed, usage.contextWindow], [120, 100, 120, 400000], 'usage gives the last call\'s input as the context in use and the model\'s context window');
    eq([conv.status, conv.lastUserAt > 0, conv.lastReplyAt > 0], ['idle', true, true], 'after the turn the conversation is idle');

    await conv.setOption('effort', 'high');
    await conv.setOption('mode', 'auto-review');
    events.length = 0;
    const asked = conv.send('approve');
    for (let i = 0; i < 100 && !events.some((e) => e.type === 'permission'); i++) await wait(10);
    const perm = events.find((e) => e.type === 'permission');
    eq(perm && [perm.request.kind, perm.request.command, perm.request.detail, perm.toolId, conv.status, conv.waitingKind],
      ['command', 'echo hi', 'needs approval', 'c1', 'waiting', 'permission'], 'an approval request shows its command and reason, and the conversation waits for it');
    const start = requests().filter((r) => r.method === 'turn/start').pop();
    eq([start.params.effort, start.params.permissions, start.params.approvalPolicy, start.params.approvalsReviewer], ['high', ':workspace', 'on-request', 'auto_review'],
      'the chosen effort goes with the next turn, and so does the mode where Codex cannot keep it in the conversation\'s settings');
    eq(conv.respondPermission(perm.requestId, 'allowOnce'), true, 'the request is answered');
    const after = await asked;
    const result = events.find((e) => e.type === 'toolResult');
    eq([after.reason, result && result.content, events.some((e) => e.type === 'permissionSettled')], ['endTurn', 'hi\n', true], 'with the approval the command runs, and the request is settled');

    events.length = 0;
    const q = conv.send('ask');
    for (let i = 0; i < 100 && !events.some((e) => e.type === 'question'); i++) await wait(10);
    const question = events.find((e) => e.type === 'question');
    eq(question && [question.message, (question.schema.properties.color.oneOf || []).map((o) => o.const)], ['Which colour?', ['red', 'blue']], 'a question from Codex shows as a form with its options');
    conv.respondQuestion(question.requestId, { action: 'accept', content: { color: 'blue' } });
    await q;
    eq(events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'You chose blue.', 'the answer reaches Codex');

    const stopped = conv.send('wait');
    for (let i = 0; i < 100 && conv.status !== 'working'; i++) await wait(10);
    conv.abort();
    eq((await stopped).reason, 'aborted', 'stopping a turn ends it as aborted');
    const file = path.join(tmp('codex-edit'), 'a.txt');
    fs.writeFileSync(file, 'one\ntwo\nthree\n');
    events.length = 0;
    const edited = conv.send(`edit ${file}`);
    for (let i = 0; i < 100 && !events.some((e) => e.type === 'permission'); i++) await wait(10);
    const editAsk = events.find((e) => e.type === 'permission');
    eq(editAsk && [editAsk.request.kind, editAsk.request.tool, editAsk.request.diff], ['edit', 'apply_patch', { path: file, before: 'one\ntwo\nthree\n', after: 'one\nTWO\nthree\n' }],
      'an approval to change a file carries the file\'s whole text before and after the change');
    conv.respondPermission(editAsk.requestId, 'deny');
    await edited;
    const declined = events.find((e) => e.type === 'toolResult' && e.id === 'f2');
    eq(declined && [declined.isError, declined.content], [true, 'The change was declined.'], 'a declined change is an error result');
    const failedTurn = await conv.send('fail');
    eq([failedTurn.reason, failedTurn.error && failedTurn.error.kind], ['error', 'contextTooLong'], 'a failed turn ends with its error');

    const list = await engine.listSessions();
    eq(list.map((s) => [s.title, s.status, s.channel]), [['Parser fix', 'waiting', 'Test']], 'the conversation list comes from thread/list with each one\'s channel');
    const models = await engine.listModels();
    eq([models.map((m) => m.id), (await engine.defaultModel()).id, modelInfoOf({ id: 'm', supportedReasoningEfforts: [] }).supports.reasoning],
      [['codex/gpt-test', 'codex/gpt-other', 'codex/gpt-mini'], 'codex/gpt-test', 'none'], 'models carry the engine\'s prefix, the default one is Codex\'s, and one without effort levels has no reasoning setting');
    const inOld = await engine.listSessions({ folders: ['/old-project', '/w'] });
    eq([inOld.map((x) => x.title), requests().filter((r) => r.method === 'thread/list' && r.params.cwd).pop().params.cwd],
      [['Parser fix', 'From last year'], [path.resolve('/old-project'), path.resolve('/w')]],
      'asked for its folders, the list has every conversation in them besides the newest, which Codex filters by exact folder');
    const listed = requests().filter((r) => r.method === 'thread/list' && !r.params.cwd && !r.params.ancestorThreadId && !r.params.archived
      && (r.params.sourceKinds || []).includes('cli')).pop();
    eq([listed.params.modelProviders, listed.params.sourceKinds], [[], ['cli', 'vscode', 'appServer']],
      'the newest conversations on the machine are asked for from every model provider, as the terminal, editors and app-server clients started them');
    await conv.setOption('effort', 'high');
    await conv.setModel('codex/gpt-mini');
    eq([conv.getModel(), conv.options().find((o) => o.id === 'effort').value], ['codex/gpt-mini', 'low'], 'a model without the chosen effort level takes its own default');
    await conv.setModel('codex/gpt-test');

    const old = await engine.session('01a2dddd-0000-7000-8000-000000000001', { cwd: '/w' });
    const resumed = requests().filter((r) => r.method === 'thread/resume').pop();
    const history = await old.history();
    eq([resumed.params.excludeTurns, history.map((e) => e.type), requests().some((r) => r.method === 'thread/read' && r.params.includeTurns)],
      [true, ['turnStart', 'userMessage', 'text', 'turnEnd'], true], 'an existing conversation resumes without its turns, and its history is read when the page asks for it');

    const pid = conv._server.pid;
    process.kill(pid);
    for (let i = 0; i < 100 && !conv._server.exited; i++) await wait(20);
    const again = await conv.send('hello');
    eq([again.reason, conv._server.pid !== pid, requests().filter((r) => r.method === 'thread/resume' && r.params.threadId === conv.id).length > 0],
      ['endTurn', true, true], 'after Codex\'s app-server exits, the next message is sent through a new one');
    let refused = null;
    try { await engine.session(held, {}); } catch (e) { refused = e; }
    eq(refused && [refused.code, /another Codex process/.test(refused.message)], ['elsewhere', true], 'opening a conversation another process holds fails with an elsewhere error');
    /* Linux lists the held locks, so a lock no process holds is waited for; elsewhere the first refusal is taken at once
       (holders.js), with nothing to name, and the conversation opens when it is asked for again. */
    const resumes = () => requests().filter((r) => r.method === 'thread/resume' && r.params.threadId === releasing).length;
    if (seesLocks()) {
      const back = await engine.session(releasing, {}).catch((e) => e);
      eq([back && back.id, resumes()], [releasing, 2],
        'a conversation whose lock is let go a moment later, as by the app-server of the window before a reload, opens on the next try');
      if (back && back.dispose) back.dispose();
    } else {
      const first = await engine.session(releasing, {}).catch((e) => e);
      const firstTry = [first && first.code, first && first.retryable, first && /which this system cannot name/.test(first.message), resumes()];
      const back = await engine.session(releasing, {}).catch((e) => e);
      eq([firstTry, back && back.id, resumes()], [['elsewhere', true, true, 1], releasing, 2],
        'with no lock list, a conversation whose lock is let go a moment later is refused at Codex\'s first refusal, as held by a process this system cannot name, and opens when asked again');
      if (back && back.dispose) back.dispose();
    }

    eq(await engine.runningElsewhere(held), '', 'runningElsewhere answers empty when no process on this machine holds the lock');

    conv.dispose();
    for (let i = 0; i < 50 && !requests().some((r) => r.method === 'thread/unsubscribe'); i++) await wait(10);
    eq(requests().some((r) => r.method === 'thread/unsubscribe'), true, 'closing a conversation unsubscribes from it, which lets Codex release its lock');
    const logTwo = path.join(tmp('codex-fake-two'), 'requests.jsonl');
    const two = createEngine({ channels: () => [{ name: 'One', program: process.execPath, args: [fake], env: {} }, { name: 'Two', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logTwo } }], env: process.env });
    try {
      const c2 = await two.createSession('/w', { channel: 'One' });
      const opt = c2.options().find((o) => o.id === 'channel');
      eq(opt && [opt.value, opt.values.map((v) => v.value)], ['One', ['One', 'Two']], 'with two channels a conversation offers the channel as an option');
      const early = await c2.setOption('channel', 'Two').then(() => null, (e) => e);
      eq([early && early.message, c2._channel], [null, 'Two'],
        'before its first message a conversation moves to another channel too, written down first so that the other channel can resume it (96zv-codex-channel-move has the rest)');
      await c2.setOption('channel', 'One');
      await c2.send('hello');
      const onePid = c2._server.pid;
      const resumesOnTwo = () => readJsonLines(logTwo).filter((r) => r.method === 'thread/resume' && r.params.threadId === c2.id).length;
      const before = resumesOnTwo();
      await c2.setOption('channel', 'Two');
      eq([c2._channel, c2.options().find((o) => o.id === 'channel').value, c2._server.pid !== onePid, resumesOnTwo() > before],
        ['Two', 'Two', true, true], 'after a turn the conversation moves: the first channel\'s app-server lets it go and the other one resumes it');
      const there = await c2.send('hello');
      eq(there.reason, 'endTurn', 'and its next message runs on the new channel');
    } finally { await two.dispose(); }
    /* A part of the engine kept in a file of its own (features.js), and the fake answering a method for it. */
    const features = require(path.join(dir, 'features.js'));
    const heard = [], disposed = [];
    const part = { create: (api) => ({
      engine: { hello: async () => (await api.server()).request('test/hello', {}), label: () => 'not this' },
      conversation: (c) => ({ partOf: () => c.id, send: () => 'not this' }),
      onNotification: (m) => heard.push(m),
      sessionInfo: (info, t) => ({ tag: `${t.id.slice(-1)}` }),
      dispose: () => disposed.push(true),
    }) };
    const extra = path.join(tmp('codex-fake-extra'), 'hello.js');
    fs.writeFileSync(extra, "module.exports = { handle: (m, p, f) => m === 'test/hello' && (f.reply({ hi: true }), true) };\n");
    features.push(part);
    const withPart = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra } }], env: process.env });
    try {
      const cp = await withPart.createSession('/w');
      await cp.send('hello');
      const rows = await withPart.listSessions();
      eq([await withPart.hello(), withPart.label, cp.partOf() === cp.id, typeof cp.send, heard.includes('turn/completed'), rows.map((r) => r.tag)],
        [{ hi: true }, 'Codex', true, 'function', true, ['1']],
        'a part of the engine in a file of its own adds engine and conversation methods without replacing any, hears the notifications, adds to the listed rows, and the fake answers its method');
    } finally {
      await withPart.dispose();
      features.splice(features.indexOf(part), 1);
    }
    eq(disposed, [true], 'and it is told when the engine is disposed');

    /* The mode a conversation ran in comes back when it is opened again, and runsUnasked() follows the mode. */
    {
      const full = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
        env: { FAKE_CODEX_RESUME_POLICY: JSON.stringify({ approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' } }) } }], env: process.env });
      try {
        const fresh = await full.createSession('/w', {});
        const before = fresh.runsUnasked();
        await fresh.setOption('mode', 'full-access');
        const after = fresh.runsUnasked();
        const reopened = await full.session('01a2dddd-0000-7000-8000-0000000000d1', { cwd: '/w' });
        eq([before, after, reopened.options().find((o) => o.id === 'mode').value, reopened.runsUnasked()], [false, true, 'full-access', true],
          'a new conversation Codex runs asking says so, Full access runs unasked, and one opened again after running with full access keeps that mode');
        fresh.dispose(); reopened.dispose();
      } finally { await full.dispose(); }
    }

    /* The token usage Codex sends right after answering thread/resume reaches the conversation it opened. */
    {
      const used = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_RESUME_USAGE: '1' } }], env: process.env });
      try {
        const again = await used.session('01a2dddd-0000-7000-8000-0000000000d2', { cwd: '/w' });
        const seen = [];
        again.on((ev) => { if (ev.type === 'usage') seen.push(ev.contextUsed); });
        for (let i = 0; i < 50 && !seen.length; i++) await wait(10);
        eq(seen, [250], 'a conversation opened again gets the token usage Codex sends with it, so the context in use shows at once');
        again.dispose();
      } finally { await used.dispose(); }
    }

    /* A conversation closed on one channel stays loaded in that channel's app-server for a while; opening it again
       uses that app-server rather than calling it held elsewhere. */
    {
      const ownHome = tmp('codex-home-own');
      const ownProc = tmp('codex-proc-own');
      fs.writeFileSync(path.join(ownProc, 'locks'), '');
      const chans = () => [{ name: 'One', program: process.execPath, args: [fake], env: { CODEX_HOME: ownHome } }, { name: 'Two', program: process.execPath, args: [fake], env: { CODEX_HOME: ownHome } }];
      const three = createEngine({ channels: chans, env: { ...process.env, CODEX_HOME: ownHome }, proc: ownProc, openWaitMs: 500 });
      try {
        const oldId = '01a2dddd-0000-7000-8000-000000000002';
        const first = await three.session(oldId, { channel: 'Two' });
        const twoPid = first._server.pid;
        first.dispose();
        await three.session('01a2dddd-0000-7000-8000-000000000003', { channel: 'One' }).then((c) => c.dispose());
        const f = path.join(ownHome, 'thread-writer-locks', `${oldId}.lock`);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, '');
        const st = fs.statSync(f, { bigint: true });
        const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
        const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
        fs.writeFileSync(path.join(ownProc, 'locks'), `1: FLOCK  ADVISORY  WRITE ${twoPid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF\n`);
        const again = await three.session(oldId, {}).catch((e) => e);
        eq([again && again._channel, again && again._server && again._server.pid === twoPid, await three.runningElsewhere(oldId)], ['Two', true, ''],
          'a conversation still loaded in this window\'s app-server of another channel opens there, and is not open elsewhere');
        if (again && again.dispose) again.dispose();
      } finally { await three.dispose(); }
    }

    /* The contextWindow setting goes with each request that opens a conversation; skillsListBudget and disabledSkills
       are written into config.toml, and what was written there is taken out again when they go back to their defaults. */
    {
      const logCfg = path.join(tmp('codex-fake-config'), 'requests.jsonl');
      const stateFile = path.join(tmp('codex-fake-config-state'), 'settings.json');
      fs.writeFileSync(stateFile, JSON.stringify({ config: { skills: { config: [{ name: 'Mine:two', enabled: false }] } } }));
      let settings = { contextWindow: { 'gpt-test': '400K', 'openai.gpt-mini': '2M' }, skillsListBudget: 5000, disabledSkills: ['Plug:one', ' Plug:one '] };
      let changed = null;
      const cfgEngine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
        env: { FAKE_CODEX_LOG: logCfg, FAKE_CODEX_THREAD_MODEL: 'gpt-mini', FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'settings.js'), FAKE_CODEX_SETTINGS_FILE: stateFile } }],
        env: process.env, codexSettings: () => settings, onDidChangeSettings: (fn) => { changed = fn; return { dispose: () => {} }; } });
      const writes = () => readJsonLines(logCfg).filter((r) => r.method === 'config/value/write' || r.method === 'skills/config/write').map((r) => ({ method: r.method, ...r.params }));
      const skillsNow = () => JSON.parse(fs.readFileSync(stateFile, 'utf8')).config.skills;
      try {
        const c1 = await cfgEngine.createSession('/w', {});
        const old = await cfgEngine.session('01a2dddd-0000-7000-8000-0000000000c1', { cwd: '/w' });
        await cfgEngine.forkSession('01a2dddd-0000-7000-8000-0000000000c1');
        const sent = readJsonLines(logCfg);
        eq([sent.find((r) => r.method === 'thread/start').params.config, sent.find((r) => r.method === 'thread/resume').params.config, sent.find((r) => r.method === 'thread/fork').params.config],
          [{ model_context_window: 400000 }, { model_context_window: 2000000 }, { model_context_window: 2000000, model_reasoning_effort: 'high' }],
          'a new conversation gets the window set for the default model; one opened again or forked gets its own model\'s, read from Codex, and a fork its source\'s effort');
        const first = sent.findIndex((r) => r.method === 'thread/start');
        eq([writes(), sent.findIndex((r) => r.method === 'skills/config/write') < first, skillsNow()],
          [[{ method: 'config/value/write', keyPath: 'skills.max_context_tokens', value: 5000, mergeStrategy: 'upsert' }, { method: 'skills/config/write', name: 'Plug:one', enabled: false }],
            true, { config: [{ name: 'Mine:two', enabled: false }, { name: 'Plug:one', enabled: false }], max_context_tokens: 5000 }],
          'the skills budget and the skill turned off are written into config.toml once, before the first conversation opens, beside the user\'s own entry');
        settings = { contextWindow: settings.contextWindow, skillsListBudget: 0, disabledSkills: [] };
        if (changed) changed();
        /* The stand-in logs a request before it handles it, and rewrites its settings file in place: until it has handled
           the last write, the file still holds the old settings, or nothing at all while it is being rewritten. */
        const back = { config: [{ name: 'Mine:two', enabled: false }] };
        const skillsRead = () => { try { return skillsNow(); } catch (_) { return null; } };
        const until = Date.now() + 5000;
        while ((writes().length < 4 || JSON.stringify(skillsRead()) !== JSON.stringify(back)) && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
        eq([writes().slice(2), skillsRead()],
          [[{ method: 'config/value/write', keyPath: 'skills.max_context_tokens', value: null, mergeStrategy: 'replace' }, { method: 'skills/config/write', name: 'Plug:one', enabled: true }],
            back],
          'back at their defaults, what was written is taken out, and the user\'s own entry stays');
        c1.dispose(); old.dispose();
      } finally { await cfgEngine.dispose(); }
      eq(requests().filter((r) => r.method === 'thread/start').every((r) => r.params.config === undefined), true, 'with none of the settings a conversation opens with no config of its own');
      eq([codexConfig.windowFor({ 'openai.gpt-6.1-sol': '1.05M' }, 'gpt-6.1-sol'), codexConfig.windowFor({ 'gpt-6.1-sol': '2M' }, 'gpt-6.1-sol'),
        codexConfig.windowFor({ 'gpt-6.1-sol': '100K' }, 'gpt-6.1-sol'), codexConfig.windowFor({ m: '512K' }, 'm'), codexConfig.windowFor({ m: 'lots' }, 'm'),
        codexConfig.configFor({}, 'm'), codexConfig.configFor({ skillsListBudget: 99999 }, 'm'), codexConfig.tidy({ skillsListBudget: 99999 }).skillsListBudget],
        [921000, 921000, 0, 512000, 0, null, null, 10000],
        'a published window loses the model\'s output and stays under the largest input Bedrock takes, one too small for that is none, another model gets the value as written, the skills budget is no part of the request, and it is at most 10,000');
    }

    /* A conversation started with no message is gone once its app-server stops: after a restart the engine still owns
       its id, opening it says Codex never kept it, and the app-server from before the restart still holding its lock
       does not count as the conversation being open elsewhere. */
    const store = tmp('codex-unsent-store');
    const codexHome = tmp('codex-home');
    const heldProc = tmp('codex-proc-held');
    /* This window's extension host, the processes holding a conversation's lock, and the other window's extension host:
       made up, so that none is this process, its app-servers or anything else that runs here
       (test/lib/fake-pids.js). */
    const HERE = fakePid(4000), HOLDER = fakePid(4242), KID_HOLDER = fakePid(4343), OTHER_HOST = fakePid(4100);
    const lockLine = (n, pid, id) => {
      const f = path.join(codexHome, 'thread-writer-locks', `${id}.lock`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, '');
      const st = fs.statSync(f, { bigint: true });
      const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
      const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
      return `${n}: FLOCK  ADVISORY  WRITE ${pid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF`;
    };
    const withEnv = (extra) => () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, CODEX_HOME: codexHome, ...extra } }];
    const first = createEngine({ channels: withEnv({}), env: process.env, storageDir: store, hostPid: HERE, version: '9.9.9' });
    let unsentId = '';
    let sentFirst = '';
    try {
      unsentId = (await first.createSession('/w', {})).id;
      const c = await first.createSession('/w', {});
      await c.send('hello');
      sentFirst = c.id;
    } finally { await first.dispose(); }
    const { createUnsentIds } = require(path.join(root, 'src', 'engines', 'unsent-ids.js'));
    const record = createUnsentIds({ dir: store });
    eq([!!record.get(unsentId), !!record.get(sentFirst)], [true, false],
      'a conversation started here stays in the record of those never sent until its first turn starts, and leaves it then');
    const sent = '01a2eeee-0000-7000-8000-00000000000a';
    fs.writeFileSync(path.join(heldProc, 'locks'), `${lockLine(1, HOLDER, unsentId)}\n${lockLine(2, HOLDER, sent)}\n`);
    const restarted = createEngine({ channels: withEnv({ FAKE_CODEX_UNKEPT: unsentId }), env: { ...process.env, CODEX_HOME: codexHome }, storageDir: store, version: '9.9.9', proc: heldProc, hostPid: HERE });
    try {
      const owned = await restarted.owns(unsentId);
      const where = [await restarted.runningElsewhere(sent), await restarted.runningElsewhere(unsentId)];
      const refused = await restarted.session(unsentId, { cwd: '/w' }).then(() => null, (e) => e);
      eq([owned, String(where[0]).includes(`pid ${HOLDER}`), where[1], refused && refused.code, refused && refused.engine, refused && refused.temporary, await restarted.owns(unsentId)],
        [true, true, '', 'notKept', 'codex', false, false],
        'after a restart, a conversation started with no message is still Codex\'s and the old app-server\'s lock does not count as open elsewhere; opening it fails with notKept, and the engine then drops it');
      const refusedOf = (pr) => pr.then(() => null, (e) => e && [e.code, e.message]);
      eq([await refusedOf(restarted.deleteSession(sent)), await refusedOf(restarted.renameSession(sent, 'New name'))],
        [['elsewhere', `Not deleted: it is open in another Codex process (pid ${HOLDER}). Close it there first.`], null],
        'a conversation another process has loaded is not deleted, the refusal saying where it is open, and is renamed, as Codex renames one whoever has it open');
      eq([requests().some((r) => r.method === 'thread/delete' && r.params.threadId === sent), requests().some((r) => r.method === 'thread/name/set' && r.params.threadId === sent && r.params.name === 'New name')],
        [false, true], 'so the delete does not reach Codex and the rename does');
      fs.mkdirSync(path.join(heldProc, String(HOLDER)), { recursive: true });
      fs.writeFileSync(path.join(heldProc, String(HOLDER), 'cmdline'), '/usr/bin/codex\0app-server\0');
      fs.writeFileSync(path.join(heldProc, String(HOLDER), 'environ'), `${HOST_ENV}=${OTHER_HOST}\0`);
      /* The other window's extension host runs: one that has gone is letting go (96h). */
      fs.mkdirSync(path.join(heldProc, String(OTHER_HOST)), { recursive: true });
      fs.writeFileSync(path.join(heldProc, String(OTHER_HOST), 'cmdline'), '/opt/code/code\0--type=extensionHost\0');
      fs.writeFileSync(path.join(heldProc, String(OTHER_HOST), 'stat'), `${OTHER_HOST} (code) S 1 0 0`);
      eq(await restarted.runningElsewhere(sent), 'Agent Tower in another window', 'a conversation another window\'s Agent Tower holds is said to be open there');
    } finally { await restarted.dispose(); }
    /* Deleting a conversation whose sub-agent another process has loaded. */
    const parent = '01a2eeee-0000-7000-8000-0000000000b1', child = '01a2eeee-0000-7000-8000-0000000000b2';
    fs.writeFileSync(path.join(heldProc, 'locks'), `${lockLine(1, KID_HOLDER, child)}\n`);
    const withChild = createEngine({ channels: withEnv({ FAKE_CODEX_CHILD: `${parent}:${child}` }), env: { ...process.env, CODEX_HOME: codexHome }, version: '9.9.9', proc: heldProc, hostPid: HERE });
    try {
      const r = await withChild.deleteSession(parent).then(() => null, (e) => e && [e.code, e.message]);
      eq(r, ['elsewhere', `Not deleted: its sub-agent "Fix the parser" is open in another Codex process (pid ${KID_HOLDER}). Close it there first.`], 'nor is one whose sub-agent another process has loaded, which is named');
      fs.writeFileSync(path.join(heldProc, 'locks'), '');
      await withChild.deleteSession(parent);
      eq(requests().filter((x) => x.method === 'thread/delete' && x.params.threadId === parent).length, 1, 'once nothing else holds them, it is deleted');
    } finally { await withChild.dispose(); }
  } catch (e) {
    bad(`the stand-in run failed: ${(e && e.stack) || e}; log: ${lines.slice(-5).join(' | ')}`);
  } finally {
    await engine.dispose();
  }
};
