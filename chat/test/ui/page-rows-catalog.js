// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations that between them make every kind of row the chat pages draw, each in the ways the view model
 * (src/ui/view-model.js reduce) makes it or does not, for the checks that count a page's rows from its events
 * (page-rows-count.test.js): CASES, each { name, events }, the events as an engine gives them. Not a test file, so the
 * runner loads it only through the tests that require it. Every id and word is made up.
 */

let clock = 1000000;
const at = () => (clock += 10);

const start = (id, more = {}) => ({ type: 'turnStart', turnId: id, at: at(), ...more });
const end = (id, reason = 'endTurn', more = {}) => ({ type: 'turnEnd', turnId: id, reason, at: at(), ...more });
const user = (text, more = {}) => ({ type: 'userMessage', text, at: at(), ...more });
const text = (delta, more = {}) => ({ type: 'text', delta, at: at(), ...more });
const think = (delta, more = {}) => ({ type: 'reasoning', delta, at: at(), ...more });
const call = (id, name = 'Bash', input = { command: `echo ${id}` }) => ({ type: 'toolCall', id, name, input, at: at() });
const result = (id, content = 'ok', more = {}) => ({ type: 'toolResult', id, content, isError: false, at: at(), ...more });
const usage = () => ({ type: 'usage', input: 10, output: 5, contextUsed: 15, costUsd: 0.01, at: at() });
/* A turn: its message, what `body` gives, and its end. */
const turn = (id, body = [], endAs = 'endTurn', more = {}) => [start(id), user(`message ${id}`), ...body, end(id, endAs, more)];

const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
const NOTICE_END = require('../../src/notices').NOTICE_END;
const task = (result) => `<task-notification>\n<tool-use-id>tu1</tool-use-id>\n<status>completed</status>\n<summary>Background command "sleep" completed (exit code 0)</summary>\n${result ? `<result>${result}</result>\n` : ''}</task-notification>`;

const CASES = [
  { name: 'a message, a reply and its usage', events: turn('t1', [text('reply'), usage()]) },
  { name: 'a turn that reports no usage', events: turn('t2', [text('reply')]) },
  { name: 'runs of thinking and words between calls', events: turn('t3', [
    think('thinking '), think('more'), text('first '), text('words'), call('c1'), result('c1'), text('after the call'),
    think('again'), call('c2'), call('c3'), result('c2'), result('c3'), text('end'), usage()]) },
  { name: 'replies the model gave one after another', events: turn('t4', [
    text('A.', { phase: 'commentary', replyId: 'r1' }), text('B.', { phase: 'commentary', replyId: 'r2' }),
    text(' more of B', { phase: 'commentary', replyId: 'r2' }), text('C.', { phase: 'final_answer', replyId: 'r3' }),
    text('D.', { phase: 'final_answer' })]) },
  { name: 'words that end a block and go on', events: turn('t5', [text('one'), { type: 'textEnd' }, text(' two'), { type: 'textEnd' }]) },
  { name: 'thinking with no words', events: turn('t6', [
    { type: 'reasoning', delta: '', durationMs: 2000, at: at() }, { type: 'reasoning', delta: '', durationMs: 12000, at: at() },
    think('with words'), { type: 'reasoning', delta: '', durationMs: 3000, at: at() }, { type: 'reasoning', delta: '', durationMs: 15000, at: at() },
    { type: 'reasoning', delta: '', narration: true, at: at() }, text('done')]) },
  { name: 'a turn that failed', events: turn('t7', [text('partial')], 'error', { error: { kind: 'unavailable', message: 'The server is down.' } }) },
  { name: 'a turn that failed at the usage limit', events: turn('t8', [], 'error', { error: { kind: 'usageLimit', message: 'You hit the limit.' } }) },
  { name: 'a turn stopped for a safety reason', events: turn('t9', [], 'error', { error: { kind: 'refused', message: 'Stopped.', banner: true } }) },
  { name: "a turn whose agent's program quit", events: turn('t10', [text('going')], 'error', { error: { kind: 'exited', message: 'The program exited', exitCode: 2 } }) },
  { name: 'a turn ended as OpenCode exited', events: turn('t11', [], 'error', { error: { kind: 'unavailable', message: 'OpenCode exited (code 1)' } }) },
  { name: 'a turn ended as Antigravity exited', events: turn('t12', [], 'error', { error: { kind: 'unavailable', message: 'Antigravity exited (code 1)' } }) },
  { name: 'a turn you stopped', events: turn('t13', [text('starting'), call('c4')], 'aborted') },
  { name: 'turns cut short', events: [
    ...turn('t14', [text('long')], 'maxTokens'), ...turn('t15', [], 'refused'), ...turn('t16', [think('only')], 'reasoningOnly'),
    ...turn('t17', [text('wants more')], 'toolUse')] },
  { name: 'an end with no turn to end', events: [end('x1', 'error', { error: { kind: 'unavailable', message: 'No such conversation.' } }), end('x2')] },
  { name: 'work before any turnStart', events: [text('out of a turn'), call('c5'), result('c5'), start('t18'), user('next'), text('reply'), end('t18')] },
  { name: 'turns the agent began by itself', events: [
    start('t19', { unsolicited: true }), text('on my own'), end('t19'),
    start('t20', { unsolicited: true, origin: 'task-notification' }), user(task(''), { synthetic: true, origin: 'task-notification' }), text('seen'), end('t20'),
    start('t21', { unsolicited: true, origin: 'task-notification' }), user(task('It printed 3.'), { synthetic: true, origin: 'task-notification' }), end('t21'),
    start('t22', { unsolicited: true, origin: 'task-notification' }), user(task(''), { synthetic: true, origin: 'task-notification', noLine: true }), end('t22'),
    start('t23', { unsolicited: true, origin: 'notice' }), user(`${NOTICE_HEAD}\n- a job ended`, { synthetic: true }), end('t23'),
    user('sent before its turn'), start('t24', { unsolicited: true }), text('answer'), end('t24')] },
  { name: 'messages the program gave the model', events: turn('t25', [
    text('before the hook'), user('go on', { synthetic: true, hook: true, origin: 'stop-hook' }), text('after the hook'),
    user('Hook said this', { synthetic: true, hook: true }), user('   ', { synthetic: true, hook: true }), user('a plugin added this', { synthetic: true }),
    user(`${NOTICE_HEAD}\n- "build" (j1) finished. Its result: all green`, { synthetic: true }),
    user(`${NOTICE_HEAD}\n- "build" (j2) finished. Its result: done\n- something else`, { synthetic: true }),
    user(`${NOTICE_HEAD}\n- a notice\n${NOTICE_END}\nand what the user typed`, { synthetic: true }),
    user('an event outside', { synthetic: true, origin: 'event' }), user('the report', { synthetic: true, origin: 'subagent-report', from: 'helper' }),
    user('<agent-message>hello</agent-message>', { synthetic: true, origin: 'subagent-message', from: 'helper' }),
    user('the prompt', { synthetic: true, origin: 'scheduled', messageId: 'w1', wakeup: 'loop_wakeup' }),
    user('the prompt, read back', { synthetic: true, origin: 'scheduled', messageId: 'w1', wakeup: 'loop_wakeup' }),
    user('a word from a peer', { synthetic: true, origin: 'peer', from: 'other' })]) },
  { name: 'messages the user sent', events: [
    ...turn('t26', [text('reply')]),
    start('t27'), user(`Supervisor notice from Agent Tower: something\n${NOTICE_END}\nthen my words`, { messageId: 'u2' }), text('ok'), end('t27'),
    start('t28'), user('held one', { held: true, messageId: 'h1' }), user('held one', { messageId: 'h1' }), user('held one', { held: true, messageId: 'h1' }), end('t28'),
    start('t29'), user('shown once', { messageId: 'u3' }), user('shown once, given again', { messageId: 'u3' }), user('own', { messageId: 'o1', ownId: true }),
    user('own again', { messageId: 'o1', ownId: true }), end('t29'),
    start('t30'), user(task('The answer is 4.')), user(task('')), end('t30'),
    start('t31'), user('Supervisor notice from Agent Tower: all done.'), end('t31')] },
  { name: 'calls the page shows no row for, and results without a call', events: [
    ...turn('t32', [call('ts1', 'ToolSearch', { query: 'x' }), result('ts1'), result('lost1'), result('lost1'), call('c6'), text('mid')]),
    ...turn('t33', [result('c6'), text('late result')])] },
  { name: 'requests', events: [
    { type: 'permission', requestId: 'p0', request: { tool: 'Bash' }, at: at() },
    ...turn('t34', [call('c7'), { type: 'permission', requestId: 'p1', request: { tool: 'Bash' }, toolId: 'c7', at: at() },
      { type: 'permissionSettled', requestId: 'p1', decision: 'allow' }, result('c7'),
      call('q1', 'AskUserQuestion', { questions: [{ question: 'Which?' }] }),
      { type: 'question', requestId: 'qr1', message: 'Which?', schema: { type: 'object', properties: {} }, toolId: 'q1', at: at() },
      { type: 'questionSettled', requestId: 'qr1', action: 'accept', answer: {} },
      { type: 'question', requestId: 'qr2', message: 'Pick', schema: { type: 'object', properties: {} }, source: 'requestUserInput', at: at() },
      { type: 'question', requestId: 'qr3', message: 'Settled', schema: { type: 'object', properties: {} }, settled: 'accept', answer: {}, at: at() },
      { type: 'question', requestId: 'qr4', message: 'Approve?', schema: { type: 'object', properties: {} }, source: 'requestUserInput', approval: { tool: 'x' }, at: at() },
      { type: 'dialog', requestId: 'd1', kind: 'autoMode', title: 'Continue?', choices: [{ id: 'go', label: 'Continue' }], at: at() },
      { type: 'dialogSettled', requestId: 'd1', choice: 'go' }]),
    { type: 'question', requestId: 'qr5', message: 'Later', schema: { type: 'object', properties: {} }, subagent: { childId: 'k9', title: 'sub' }, at: at() }] },
  { name: 'subagents', events: turn('t35', [
    call('task1', 'Task', { prompt: 'look', description: 'Look' }),
    { type: 'subagent', childId: 'k1', title: 'Look', toolId: 'task1', status: 'running', at: at() },
    { type: 'subagent', childId: 'k1', title: 'Look', event: { type: 'text', delta: 'seen' }, at: at() },
    { type: 'subagent', childId: 'k1', title: 'Look', status: 'done', at: at() },
    { type: 'subagent', childId: 'k2', title: 'Alone', status: 'running', at: at() },
    { type: 'subagent', childId: 'k2', title: 'Alone', toolId: 'task2', at: at() },
    call('task2', 'Task', { prompt: 'later' }),
    { type: 'subagent', childId: 'k2', title: 'Alone', status: 'done', at: at() },
    { type: 'subagent', childId: 'k3', title: 'Talker', sent: true, at: at() }, { type: 'subagent', childId: 'k3', title: 'Talker', sent: true, at: at() },
    { type: 'subagent', title: 'no child', at: at() }, result('task1'), result('task2'), text('they are done')]) },
  { name: "the agent's own rows", events: turn('t36', [
    { type: 'other', kind: 'turn/diff/updated', id: 'diff:t36', title: 'Edited a.txt', text: '@@ -1 +1 @@\n-a\n+b', status: 'done', at: at() },
    { type: 'other', kind: 'turn/diff/updated', id: 'diff:t36', title: 'Edited a.txt and b.txt', status: 'done', at: at() },
    { type: 'other', kind: 'modelChanged', title: 'Model changed', at: at() }, { type: 'other', kind: 'hook/completed', title: 'Hook ran', at: at() },
    { type: 'other', kind: 'blank', title: '   ', at: at() }, { type: 'other', kind: '', at: at() },
    { type: 'other', kind: 'promptBlocked', id: 'pb1', title: 'Blocked', detail: { prompt: 'message t36' }, at: at() },
    { type: 'other', kind: 'promptBlocked', id: 'pb2', title: 'Blocked', detail: { prompt: 'something else' }, at: at() },
    { type: 'other', kind: 'promptBlocked', id: 'pb2', title: 'Blocked again', detail: { prompt: 'something else' }, at: at() }]) },
  { name: 'compactions', events: [
    ...turn('t37', [{ type: 'compaction', status: 'running', at: at() }, { type: 'compaction', status: 'running', at: at() }, { type: 'compaction', status: 'completed', summary: 's', at: at() },
      { type: 'compaction', status: 'completed', summary: 't', at: at() }, { type: 'compaction', status: 'nonsense', at: at() }, text('after')]),
    { type: 'compaction', status: 'failed', error: 'no', at: at() }] },
  { name: 'steps left out of the view', events: [
    ...turn('t38', [{ type: 'stepsLeftOut', events: [call('g1'), result('g1')] }, text('kept'), { type: 'stepsLeftOut', events: [call('g2')] }, text(' kept too')]),
    start('t39'), { type: 'stepsLeftOut', events: [think('gone')] }, end('t39'), ...turn('t40', [{ type: 'stepsLeftOut', events: [call('g3')] }, text('x')])] },
  { name: 'events that make no row', events: turn('t41', [
    { type: 'title', title: 'A title' }, { type: 'retry', attempt: 1, waitMs: 100, at: at() }, { type: 'background', id: 'bg1', kind: 'shell', title: 'sleep', status: 'running', at: at() },
    { type: 'runningInTurn', count: 1, at: at() }, { type: 'context', window: 1000, autoCompactAt: 900, modelId: 'm' }, { type: 'queue', items: [] },
    { type: 'sendWait', reason: '' }, call('c8'), { type: 'toolOutput', id: 'c8', delta: 'out', at: at() }, { type: 'toolProgress', id: 'c8', message: 'half', at: at() },
    result('c8'), { type: 'toolEnd', id: 'c8', outcome: 'declined', at: at() }, { type: 'toolSkill', id: 'c8', file: '/x/SKILL.md', at: at() },
    { type: 'userSkill', messageId: 'um', name: 's', file: '/x', at: at() }, { type: 'userMessageTime', messageId: 'um', at: at() },
    { type: 'userMessageRecorded', clientId: 'c', messageId: 'um' }, { type: 'autoModeBlock', toolId: 'c8', reason: 'no' }, { type: 'foreground', toolId: 'c8', at: at() },
    { type: 'thinkingTokens', estimate: 10 }, { type: 'error', error: { message: 'an error event' } }, { type: 'goal', goal: null },
    { type: 'userMessageWithdrawn', messageId: 'zz', reason: 'unsent' }, usage()]) },
];

module.exports = { CASES };
