// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of an Antigravity conversation (src/antigravity/index.js): session/prompt from its start to its end, a stop
 * with session/cancel, a permission request and a form answered from the page, and a message sent while the turn runs,
 * which goes to agy at once as a prompt of its own and joins that turn. The stand-in agy (test/fake-agy.js) runs in this
 * process; a prompt's first word says what its turn does. Ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const { CWD, setup, until, nextEvent, record, types } = require('./helpers');

test('a turn from its prompt to its end: the message, thinking, a tool, the reply, its usage and its title', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const statuses = [];
  conv.on((ev) => { if (ev.type === 'toolCall') statuses.push(conv.status); });
  const end = await conv.send('tools please');
  assert.equal(end.type, 'turnEnd');
  assert.equal(end.reason, 'endTurn');
  assert.deepEqual(agents[0].sent('session/prompt')[0].params, { sessionId: conv.id, prompt: [{ type: 'text', text: 'tools please' }] });
  /* The second reasoning event times the thought that the tool call ended (mapper.js timeThoughts). */
  assert.deepEqual(types(events).filter((x) => x !== 'pending' && x !== 'commands'),
    ['turnStart', 'userMessage', 'userMessageTaken', 'reasoning', 'reasoning', 'toolCall', 'toolResult', 'text', 'usage', 'title', 'usage', 'textEnd', 'turnEnd']);
  const start = events[0];
  assert.equal(start.modelId, 'antigravity/gemini-pro');
  assert.equal(start.effort, 'high');
  const said = events[1];
  assert.equal(said.text, 'tools please');
  assert.equal(said.ownId, true);
  assert.deepEqual(events[2], { type: 'userMessageTaken', messageId: said.messageId });
  const call = events.find((e) => e.type === 'toolCall');
  assert.equal(call.name, 'read');
  assert.equal(call.input.path, `${CWD}/a.js`);
  assert.equal(events.find((e) => e.type === 'toolResult').content, 'const a = 1;');
  assert.equal(events.find((e) => e.type === 'text').delta, 'a.js sets a to 1.');
  const used = events.filter((e) => e.type === 'usage');
  assert.equal(used[0].contextUsed, 2048);
  assert.equal(used[1].input, 1800);
  assert.equal(used[1].output, 248);
  assert.deepEqual(statuses, ['working']);
  assert.equal(conv.status, 'idle');
  assert.equal(conv.title, 'tools please');
  assert.ok(conv.lastReplyAt >= conv.lastUserAt && conv.lastUserAt > 0);
  assert.deepEqual(events.filter((e) => e.type === 'pending').pop(), { type: 'pending', items: [] }, 'nothing left running once the turn is over');
  const history = await conv.history();
  assert.deepEqual(types(history), [], 'a conversation started here has no history to redraw');
});

test('stopping a turn sends session/cancel, and the turn ends as stopped', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const ending = conv.send('hold on');
  await until(() => agents[0].sent('session/prompt').length === 1, 'the prompt sent');
  assert.equal(conv.status, 'working');
  conv.abort();
  const end = await ending;
  assert.equal(end.reason, 'aborted');
  assert.deepEqual(agents[0].sent('session/cancel').map((m) => m.params), [{ sessionId: conv.id }]);
  assert.equal(conv.status, 'idle');
  assert.equal((await conv.send('hello')).reason, 'endTurn', 'the next message starts a turn of its own');
});

test('a permission request is shown, waits for the page and goes back with the option it picked', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const seen = [];
  conv.on((ev) => {
    if (ev.type !== 'permission') return;
    seen.push([ev.request.kind, ev.request.command, conv.status, conv.waitingTool, conv.waitingKind]);
    const decision = ['allowOnce', 'deny', 'allowSession'][seen.length - 1];
    setImmediate(() => assert.equal(conv.respondPermission(ev.requestId, decision), true));
  });
  await conv.send('permission to run');
  await conv.send('permission again');
  await conv.send('permission always');
  assert.deepEqual(seen, [['command', 'echo hi', 'waiting', 'bash', 'permission'], ['command', 'echo hi', 'waiting', 'bash', 'permission'], ['command', 'echo hi', 'waiting', 'bash', 'permission']]);
  assert.deepEqual(agents[0].answers().map((r) => r.outcome), [{ outcome: 'selected', optionId: 'once' }, { outcome: 'selected', optionId: 'reject' }, { outcome: 'selected', optionId: 'always' }]);
  assert.deepEqual(events.filter((e) => e.type === 'permissionSettled').map((e) => e.decision), ['allowOnce', 'deny', 'allowSession']);
  assert.deepEqual(events.filter((e) => e.type === 'text').map((e) => e.delta), ['allowed', 'denied', 'allowed']);
  const perm = events.find((e) => e.type === 'permission');
  assert.equal(perm.toolId, 'call_1_run');
  assert.ok(types(events).indexOf('toolCall') < types(events).indexOf('permission'));
  assert.equal(conv.respondPermission(perm.requestId, 'allowOnce'), false, 'answered once');
});

test("a form agy asks with elicitation/create is shown as a question, and goes back with the page's answer", async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const answers = [{ action: 'accept', content: { colour: 'blue' } }, { action: 'decline' }, { action: 'cancel' }];
  const status = [];
  conv.on((ev) => {
    if (ev.type !== 'question') return;
    status.push([conv.status, conv.waitingKind]);
    const a = answers[status.length - 1];
    setImmediate(() => conv.respondQuestion(ev.requestId, a));
  });
  assert.equal((await conv.send('form one')).reason, 'endTurn');
  assert.equal((await conv.send('form two')).reason, 'endTurn');
  assert.equal((await conv.send('form three')).reason, 'aborted', 'a cancelled form ends the turn as cancelled');
  const q = events.find((e) => e.type === 'question');
  assert.equal(q.message, 'Which colour?');
  assert.deepEqual(q.schema.properties.colour.enum, ['red', 'blue']);
  assert.deepEqual(status, [['waiting', 'question'], ['waiting', 'question'], ['waiting', 'question']]);
  assert.deepEqual(agents[0].answers(), answers);
  assert.deepEqual(events.filter((e) => e.type === 'questionSettled').map((e) => [e.action, e.answer]),
    [['accept', { colour: 'blue' }], ['decline', undefined], ['cancel', undefined]]);
  assert.deepEqual(events.filter((e) => e.type === 'text').map((e) => e.delta), ['you picked blue', 'no answer']);
});

test('a message sent while a turn runs goes to agy at once, and joins that turn', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const first = conv.send('steer this');
  await nextEvent(conv, (e) => e.type === 'text' && e.delta === 'working.');
  const second = conv.send('and also this');
  await until(() => agents[0].sent('session/prompt').length === 2, 'the second prompt');
  assert.deepEqual(agents[0].sent('session/prompt')[1].params, { sessionId: conv.id, prompt: [{ type: 'text', text: 'and also this' }] });
  assert.deepEqual(conv.unsent(), []);
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.reason, 'endTurn');
  assert.equal(b, a, 'both end with the turn they are in');
  assert.equal(types(events).filter((x) => x === 'turnStart').length, 1);
  assert.equal(types(events).filter((x) => x === 'turnEnd').length, 1);
  const joined = events.filter((e) => e.type === 'userMessage')[1];
  assert.equal(joined.text, 'and also this');
  assert.ok(joined.clientId);
  assert.ok(events.some((e) => e.type === 'userMessageTaken' && e.clientId === joined.clientId), 'agy took it into the turn');
  assert.ok(types(events).indexOf('turnEnd') > events.indexOf(joined));
  assert.deepEqual(events.filter((e) => e.type === 'text').map((e) => e.delta), ['working.', 'noted: and also this']);
});

test('a message sent before the running turn has reached agy follows it there, in order, into the same turn', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  await ag.restart();
  const events = record(conv);
  const first = conv.send('steer first');
  const second = conv.send('second');
  assert.equal(conv.unsent().length, 2, 'neither has gone while agy starts');
  const [a, b] = await Promise.all([first, second]);
  assert.equal(b, a);
  assert.deepEqual(agents[1].sent('session/prompt').map((m) => m.params.prompt[0].text), ['steer first', 'second']);
  assert.equal(types(events).filter((x) => x === 'turnStart').length, 1);
});

test('a message joining a turn whose agy does not start is withdrawn unsent, as that turn\'s own message is', async (t) => {
  const { ag } = setup(t, { initializeTimeoutMs: 300, restartFirstMs: 60000, plans: [{}, { silent: true }] });
  const conv = await ag.createSession(CWD);
  await ag.restart();
  const events = record(conv);
  const first = conv.send('steer first');
  const second = conv.send('second');
  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual([a.reason, a.error.kind], ['error', 'notStarted']);
  assert.equal(b, null);
  await until(() => events.filter((e) => e.type === 'userMessageWithdrawn').length === 2, 'both withdrawn');
  const shown = events.filter((e) => e.type === 'userMessage').map((e) => e.messageId);
  assert.deepEqual(events.filter((e) => e.type === 'userMessageWithdrawn').map((e) => [e.messageId, e.reason]), shown.map((id) => [id, 'unsent']));
});

test("a run turn of the stand-in runs its command as agy's run_command does, naming the conversation in its environment", async (t) => {
  const { shellCommand } = require('../../src/host/shell-calls');
  const { ag } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const command = process.platform === 'win32' ? 'Write-Output "id=$env:ANTIGRAVITY_CONVERSATION_ID"' : 'echo "id=$ANTIGRAVITY_CONVERSATION_ID"';
  const end = await conv.send(`run ${command}`);
  assert.equal(end.type, 'turnEnd');
  const call = events.find((e) => e.type === 'toolCall');
  assert.deepEqual([call.name, shellCommand('antigravity', call.name, call.input)], ['run_command', command]);
  assert.equal(events.find((e) => e.type === 'toolResult').content.trim(), `id=${conv.id}`);
  assert.equal(events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), `id=${conv.id}`);
});

test("a turn agy does not stop while another conversation's turn runs is ended here, saying agy restarts once no conversation using it runs a turn", async (t) => {
  const { ag, agents } = setup(t, { stopWaitMs: 50 });
  const busy = await ag.createSession(CWD);
  const stuck = await ag.createSession(CWD);
  const running = busy.send('hold on');
  const ending = stuck.send('stuck for good');
  await until(() => agents[0].sent('session/prompt').length === 2, 'both prompts sent');
  stuck.abort();
  const end = await ending;
  assert.deepEqual([end.reason, end.error && end.error.kind, end.error && end.error.message], ['error', 'stuck',
    'agy did not stop the turn within 0 seconds, so it was ended here. agy restarts once no other conversation using this agy is running a turn, and a message you send here waits until then.']);
  busy.abort();
  await running;
});
