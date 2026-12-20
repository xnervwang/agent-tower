// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn the agent began on its own says what began it (turnStart `origin`), and the message the program gave the model
 * for it (a synthetic userMessage with the same `origin`) is drawn as the Claude Code panel draws it: a line for a
 * background task that ended, an aside that opens to a subagent's report, a wake-up box for a scheduled prompt, and
 * another conversation's message as a message from it. What follows the turn's own line takes its place.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const messageLine = require('../../../src/message-line');

const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
const notice = (id, summary) => `<task-notification>\n<task-id>${id}</task-id>\n<status>completed</status>\n<summary>${summary}</summary>\n</task-notification>`;
const NOTICE = `${notice('b1', 'Background command "Start the long job" completed (exit code 0)')}\nRead the output file.`;

function run(engine, events) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  let t = T0;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}
/* The rows the page shows: hidden ones are left out. */
const shown = (s) => s.items.filter((i) => i.hidden !== true);
const lines = (s) => shown(s).filter((i) => i.kind === 'notice').map((i) => i.text);

test('a turn begun for a background task that ended shows that task in one line, in place of the turn\'s own', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: NOTICE, at: T0, synthetic: true, origin: 'task-notification' },
    { type: 'text', delta: 'The job finished.' },
    { type: 'turnEnd', turnId: 'r1', reason: 'endTurn', at: T0 + 5 },
  ]);
  assert.deepEqual(lines(s), ['Background command "Start the long job" completed (exit code 0)']);
  assert.equal(s.items.filter((i) => i.kind === 'user').length, 0, 'it is not drawn as the user\'s message');
  assert.deepEqual([s.items[0].unsolicited, s.items[0].origin, s.items[0].own], [true, 'task-notification', false]);
});

test('two tasks that ended in one turn are two lines', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: notice('a1', 'Agent "Count to three" finished'), at: T0, synthetic: true, origin: 'task-notification' },
    { type: 'userMessage', text: notice('b1', 'Background command "Sleep twenty" completed (exit code 0)'), at: T0, synthetic: true, origin: 'task-notification' },
    { type: 'text', delta: 'Both ended.' },
  ]);
  assert.deepEqual(lines(s), ['Agent "Count to three" finished', 'Background command "Sleep twenty" completed (exit code 0)']);
  assert.ok(lines(s).every((l) => !/started this turn on its own/.test(l)), 'the turn\'s own line gave way to the first');
});

test('the line of a turn begun for no named reason gives way to the first message that says one, with its time', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true },
    { type: 'userMessage', text: notice('a1', 'Agent "Count to three" finished'), at: T0 + 9000, synthetic: true, origin: 'task-notification' },
    { type: 'userMessage', text: notice('b1', 'Background command "Sleep twenty" completed (exit code 0)'), at: T0 + 9500, synthetic: true, origin: 'task-notification' },
  ]);
  assert.deepEqual(lines(s), ['Agent "Count to three" finished', 'Background command "Sleep twenty" completed (exit code 0)']);
  assert.deepEqual([s.items[0].origin, s.items[0].at, s.items[0].own], ['task-notification', T0 + 9000, false], 'it takes the message\'s origin and time');
  const peer = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true },
    { type: 'userMessage', text: 'Ship it.', at: T0, synthetic: true, origin: 'peer', from: 'Release desk' },
  ]);
  assert.deepEqual([lines(peer), shown(peer).map((i) => i.kind)], [[], ['user']], 'a message from another conversation hides it');
  const oc = run('opencode', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true }, { type: 'text', delta: 'Done.' }]);
  assert.deepEqual(lines(oc), ['OpenCode started this turn on its own, for a background subagent or command.'], 'with nothing that says why, it stays');
});

test('a subagent\'s end that brings its result is its line alone on a Claude Code page, in place of the turn\'s own line, and on another page also a message of the subagent\'s', () => {
  const ended = `<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n<summary>Agent "Count to three" finished</summary>\n<result>three\n\nNothing else.</result>\n</task-notification>`;
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: ended, at: T0, synthetic: true, origin: 'task-notification' },
  ]);
  assert.deepEqual(lines(s), ['Agent "Count to three" finished'], 'its line, drawn as the panel draws a task\'s end');
  assert.equal(shown(s).filter((i) => i.own === true).length, 0, "the turn's own line gave way");
  assert.equal(shown(s).filter((i) => i.kind === 'user').length, 0, 'no message of the subagent\'s: Claude Code\'s panel draws a notice as its summary\'s line alone');
  const end = shown(s).find((i) => i.kind === 'notice');
  assert.deepEqual([end.system, end.raw], [true, ended], 'its line is the program\'s, opening to the notice as it came');
  const plain = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0 }, { type: 'userMessage', text: ended, at: T0 }]);
  assert.deepEqual(shown(plain).map((i) => [i.kind, i.sender ? i.sender.title : i.text]), [['notice', 'Agent "Count to three" finished']], 'told in a message nobody marked, the same');
  const other = run('opencode', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: ended, at: T0, synthetic: true, origin: 'task-notification' },
  ]);
  const said = shown(other).find((i) => i.kind === 'user');
  assert.deepEqual([said.text, said.sender, said.origin], ['three\n\nNothing else.', { kind: 'subagent', sourceId: '', sessionId: '', title: 'Count to three' }, 'task-notification'],
    'on another agent\'s page the result is a message of the subagent\'s before the line');
  assert.deepEqual(lines(other), ['Agent "Count to three" finished']);
  assert.equal(vm.taskNoticeOf(NOTICE).result, '', 'a command\'s end has no result');
});

test('a task\'s end told in a message nobody marked still carries its origin, for the page\'s time', () => {
  const s = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0 }, { type: 'userMessage', text: NOTICE, at: T0 }]);
  const line = s.items.find((i) => i.kind === 'notice');
  assert.deepEqual([line.text, line.origin, line.own], ['Background command "Start the long job" completed (exit code 0)', 'task-notification', undefined]);
});

test('the turn\'s own line names the origin while no message has come, and the agent by its name', () => {
  const s = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'subagent-report' }]);
  assert.deepEqual(lines(s), ['Claude Code started this turn on its own: a subagent handed back its report.']);
  assert.equal(s.items[0].own, true);
  const t = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'scheduled' }]);
  assert.deepEqual(lines(t), ['Claude Code started this turn on its own, for a scheduled prompt.']);
  const plain = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true }]);
  assert.deepEqual(lines(plain), ['Claude Code started this turn on its own, for a background task or a scheduled prompt.']);
  const oc = run('opencode', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true }]);
  assert.deepEqual(lines(oc), ['OpenCode started this turn on its own, for a background subagent or command.']);
  assert.deepEqual([oc.items[0].origin, oc.items[0].own], [undefined, true], 'a line with no origin is not one the page dates');
  const other = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'something-else' }]);
  assert.deepEqual(lines(other), ['Claude Code started this turn on its own, for a background task or a scheduled prompt.'], 'an origin it does not know is the plain line');
});

test('a subagent\'s report is a message of the subagent\'s, named by it, in place of the turn\'s own line', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'subagent-report' },
    { type: 'userMessage', text: 'three\n\nThat is all.', at: T0, synthetic: true, origin: 'subagent-report', from: 'Count to three' },
  ]);
  assert.deepEqual(lines(s), []);
  const said = shown(s).find((i) => i.kind === 'user');
  assert.deepEqual([said.sender, said.text, said.origin, said.turn], [{ kind: 'subagent', sourceId: '', sessionId: '', title: 'Count to three' }, 'three\n\nThat is all.', 'subagent-report', 'r1']);
  assert.equal(vm.head(s).byMessage, false, 'the turn it began carries on the user\'s work, and ends with a chime');
  const tool = run('claude', [{ type: 'turnStart', turnId: 'r1', at: T0 }, { type: 'userMessage', text: 'Done', at: T0, synthetic: true, origin: 'subagent-report', from: 'Count', fromTool: 'toolu_1' }]);
  assert.equal(shown(tool)[0].sender.toolId, 'toolu_1', 'the call that started it, where the engine names it');
  assert.equal(s.items[0].hidden, true, 'the turn\'s own line is hidden, not removed');
  const inTurn = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0 },
    { type: 'userMessage', text: 'Look at the retries', at: T0 },
    { type: 'userMessage', text: 'Report', at: T0, synthetic: true, origin: 'subagent-report' },
  ]);
  assert.deepEqual(shown(inTurn).map((i) => [i.kind, i.text, i.sender && i.sender.title]), [['user', 'Look at the retries', undefined], ['user', 'Report', 'Subagent']]);
  assert.equal(vm.head(inTurn).byMessage, false, 'the user\'s turn stays the user\'s');
});

test('a scheduled prompt is a wake-up box with its words and what fired it, in the panel\'s words', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'scheduled' },
    { type: 'userMessage', text: 'Check the build again.', at: T0, synthetic: true, origin: 'scheduled', wakeup: 'schedule_wakeup' },
    { type: 'text', delta: 'Built.' },
  ]);
  assert.deepEqual(lines(s), []);
  const box = shown(s).find((i) => i.kind === 'user');
  assert.deepEqual([box.text, box.wakeup, box.fired, box.turn], ['Check the build again.', true, 'Scheduled task started', 'r1']);
  assert.equal(vm.head(s).byMessage, true, 'its turn is not the user\'s, so it ends without a chime');
  const fired = (wakeup) => shown(run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'scheduled' },
    { type: 'userMessage', text: 'x', at: T0, synthetic: true, origin: 'scheduled', ...(wakeup ? { wakeup } : {}) },
  ])).find((i) => i.kind === 'user').fired;
  assert.deepEqual([fired('loop_wakeup'), fired('cron'), fired('')], ['Loop woke up', 'Scheduled task started', 'Scheduled prompt started']);
});

test('another conversation\'s message is a message from it, in place of the turn\'s own line', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'peer' },
    { type: 'userMessage', text: 'Can you take the tests?', at: T0, synthetic: true, origin: 'peer', from: 'Release desk', messageId: 'm1' },
  ]);
  assert.deepEqual(lines(s), []);
  const msg = s.items.find((i) => i.kind === 'user');
  assert.deepEqual([msg.text, msg.sender, msg.messageId], ['Can you take the tests?', { sourceId: 'claude-code', sessionId: '', title: 'Release desk' }, 'm1']);
  assert.equal(vm.head(s).byMessage, true, 'the turn is a message\'s, not the user\'s');
});

test('the sending session the engine names makes the sender one the page can open', () => {
  const SID = '0a0b0c0d-1111-4222-8333-444455556666';
  const envelope = 'Another Claude session sent a message:\n<cross-session-message from="uds:/peer.sock" from-name="helper-a4">\nPlease reply PONG.\n</cross-session-message>';
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'peer' },
    { type: 'userMessage', text: envelope, at: T0, synthetic: true, origin: 'peer', from: 'helper-a4', fromSession: SID },
  ]);
  const msg = s.items.find((i) => i.kind === 'user');
  assert.deepEqual([msg.text, msg.sender], ['Please reply PONG.', { sourceId: 'claude-code', sessionId: SID, title: 'helper-a4', nameOnly: true }]);
  const CODEX = '11111111-2222-4333-8444-555555555555';
  const line = messageLine.compose({ title: 'Release desk', sourceId: 'codex', sessionId: CODEX, text: 'Ship it.' });
  const t = run('claude', [{ type: 'userMessage', text: line, at: T0, synthetic: true, origin: 'peer', from: 'x', fromSession: SID }]);
  const sent = t.items.find((i) => i.kind === 'user');
  assert.deepEqual([sent.text, sent.sender], ['Ship it.', { sourceId: 'codex', sessionId: CODEX, title: 'Release desk' }], 'an Agent Tower line names its own conversation');
});

test('a synthetic message without an origin is still left out', () => {
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0 },
    { type: 'userMessage', text: 'hook context', at: T0, synthetic: true },
  ]);
  assert.deepEqual(s.items, []);
});

test('a turn a scheduled prompt, another conversation or what a subagent sent while it ran began ends without a chime; one a task\'s end or a subagent\'s report began chimes', () => {
  const C = require('../../media/composer.js');
  for (const origin of ['scheduled', 'peer', 'subagent-message']) {
    const s = run('claude', [{ type: 'turnStart', turnId: 't1', unsolicited: true, origin }, { type: 'text', delta: 'done' }]);
    assert.equal(vm.head(s).byMessage, true, `${origin}: before any message comes`);
    const was = vm.head(s);
    const ended = vm.head(vm.reduce(s, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }, T0 + 60000));
    assert.equal(C.chimeKind(was, ended), null, `${origin}: no chime`);
  }
  const task = run('claude', [{ type: 'turnStart', turnId: 't1', unsolicited: true, origin: 'task-notification' }, { type: 'text', delta: 'done' }]);
  const ended = vm.head(vm.reduce(task, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }, T0 + 60000));
  assert.equal(C.chimeKind(vm.head(task), ended), 'done', "a background task's end carries on the user's work");
  const began = run('claude', [{ type: 'turnStart', turnId: 't1', unsolicited: true, origin: 'subagent-report' }, { type: 'text', delta: 'done' }]);
  const over = vm.head(vm.reduce(began, { type: 'turnEnd', turnId: 't1', reason: 'endTurn' }, T0 + 60000));
  assert.equal(C.chimeKind(vm.head(began), over), 'done', "so does a subagent's report, which hands back work the user asked for");
  const report = run('claude', [{ type: 'turnStart', turnId: 't1', unsolicited: true }, { type: 'userMessage', synthetic: true, origin: 'subagent-report', text: 'All tests pass.', from: 'tests' }]);
  assert.equal(vm.head(report).byMessage, false, 'a report that comes into a turn of the agent\'s own leaves it chiming');
  const said = run('claude', [{ type: 'turnStart', turnId: 't1', unsolicited: true }, { type: 'userMessage', synthetic: true, origin: 'subagent-message', text: 'Halfway.', from: 'tests' }]);
  assert.equal(vm.head(said).byMessage, true, 'what a subagent sent while it ran makes a turn of the agent\'s own the message\'s');
  const users = run('claude', [{ type: 'turnStart', turnId: 't1' }, { type: 'userMessage', text: 'go' },
    { type: 'userMessage', synthetic: true, origin: 'subagent-report', text: 'All tests pass.', from: 'tests' }]);
  assert.equal(vm.head(users).byMessage, false, "a report that comes into the user's turn leaves it the user's");
});

test('a turn a notice of Agent Tower began has no line saying the agent began it, and ends without a chime unless the user wrote in it', () => {
  const NOTE = 'Agent Tower notice, not a message from the user: News of a `claude --bg` session this conversation started.\n- (a1b2c3d4) finished';
  const s = run('claude', [
    { type: 'turnStart', turnId: 'n1', at: T0, unsolicited: true },
    { type: 'userMessage', text: NOTE, at: T0, synthetic: true },
    { type: 'text', delta: 'The session finished.' },
  ]);
  assert.deepEqual(lines(s), [], 'the line saying Claude Code began it is hidden');
  assert.deepEqual(shown(s).filter((i) => i.kind === 'aside').map((i) => i.label), ['Agent Tower notice'], 'the notice says what began it, folded');
  assert.equal(vm.head(s).byMessage, true, 'it ends without a chime');
  const typed = run('claude', [{ type: 'turnStart', turnId: 'n1' }, { type: 'userMessage', text: 'go' }, { type: 'userMessage', text: NOTE, synthetic: true }]);
  assert.equal(vm.head(typed).byMessage, false, "a notice that comes into the user's turn leaves it the user's");
  const named = run('claude', [{ type: 'turnStart', turnId: 'n1', unsolicited: true, origin: 'notice' }, { type: 'userMessage', text: NOTE, synthetic: true }]);
  assert.deepEqual([lines(named), vm.head(named).byMessage], [[], true], 'a turnStart that names the notice as its origin draws no line either');
});

test('a subagent\'s or a background command\'s end has the parts the Claude Code panel draws it in; any other end stays its words', () => {
  const end = (summary, status = 'completed') => `<task-notification>\n<task-id>x</task-id>\n<status>${status}</status>\n<summary>${summary}</summary>\n</task-notification>`;
  const s = run('claude', [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true },
    { type: 'userMessage', text: end('Agent "Count Python files" finished'), synthetic: true, origin: 'task-notification' },
    { type: 'userMessage', text: end('Background command "Run a 30-second sleep" completed (exit code 0)'), synthetic: true, origin: 'task-notification' },
    { type: 'userMessage', text: end('Background command "Build it" failed with exit code 2', 'failed'), synthetic: true, origin: 'task-notification' },
    { type: 'userMessage', text: end('Background command "Serve" was stopped', 'killed'), synthetic: true, origin: 'task-notification' },
  ]);
  assert.deepEqual(shown(s).filter((i) => i.kind === 'notice').map((i) => i.task || i.text), [
    { kind: 'Agent', name: 'Count Python files', end: 'Finished', failed: false },
    { kind: 'Command', name: 'Run a 30-second sleep', end: 'Finished', failed: false },
    { kind: 'Command', name: 'Build it', end: 'Exit code 2', failed: true },
    'Background command "Serve" was stopped',
  ]);
});

test("a subagent's end that brings its report is its line on a Claude Code page, and on another page also its report, said by the subagent", () => {
  const end = '<task-notification>\n<task-id>a1</task-id>\n<tool-use-id>toolu_7</tool-use-id>\n<status>completed</status>\n<summary>Agent "Count Python files" finished</summary>\n<result>17</result>\n</task-notification>';
  const rows = (engine) => shown(run(engine, [
    { type: 'turnStart', turnId: 'r1', at: T0, unsolicited: true, origin: 'task-notification' },
    { type: 'userMessage', text: end, at: T0, synthetic: true, origin: 'task-notification' },
  ])).filter((i) => i.kind === 'user' || i.kind === 'notice').map((i) => (i.kind === 'user' ? `${i.sender.title} (${i.sender.toolId}): ${i.text}` : i.task));
  const line = { kind: 'Agent', name: 'Count Python files', end: 'Finished', failed: false };
  assert.deepEqual(rows('claude'), [line], 'the line alone, as Claude Code\'s panel draws the notice');
  assert.deepEqual(rows('opencode'), ['Count Python files (toolu_7): 17', line]);
  const plain = (engine) => shown(run(engine, [{ type: 'turnStart', turnId: 'r1', at: T0 }, { type: 'userMessage', text: end.replace('Agent "Count Python files" finished', 'Something else'), at: T0 }]))
    .map((i) => [i.kind, i.sender ? i.sender.title : i.text]);
  assert.deepEqual(plain('claude'), [['notice', 'Something else']], 'an end it cannot read keeps its line');
  assert.deepEqual(plain('opencode'), [['user', 'Subagent'], ['notice', 'Something else']], 'and on another page is said by a subagent it cannot name');
});
