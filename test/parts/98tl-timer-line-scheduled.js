// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first line of a scheduled task's message (chat/src/timer-line.js) beside a wake-up's: how it is made from the
 * task's name, and that every reader of a conversation's messages takes either for the timer's, not the user's: the
 * turn's owner, the chat page's item and its folded line, the reply files, the engines' readings of when the user last
 * wrote (Claude Code, Codex, OpenCode), and the titles made from the user's words. The wake-up keeps its own line.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const C = (f) => require(path.join(root, 'chat', 'src', f));
  const T = C('timer-line.js');
  const { PREFIX } = require(path.join(root, 'src', 'engines', 'codex', 'wakeup.js'));

  /* ---------- the line ---------- */
  const head = T.scheduledPrefix('Morning triage');
  eq(head, '[Scheduled task "Morning triage": sent by its schedule, not by the user, and not an answer to anything waiting for one.]\n',
    'a scheduled task\'s first line names the task and says the schedule sent it, not the user, answering nothing');
  eq(T.scheduledPrefix('A "quoted" [name]\nwith two lines'), '[Scheduled task "A quoted name with two lines": sent by its schedule, not by the user, and not an answer to anything waiting for one.]\n',
    'its name goes on one line, without the quotes and brackets that would end the line early');
  eq(T.scheduledPrefix('x'.repeat(200)).length < 200 && T.scheduledPrefix('x'.repeat(200)).includes('…'), true, 'a long name is cut short');
  eq(T.scheduledPrefix('  '), '[Scheduled task: sent by its schedule, not by the user, and not an answer to anything waiting for one.]\n', 'and one with no name has none on it');
  eq(PREFIX, T.WAKEUP_PREFIX, 'a wake-up keeps its own first line, from the same module');
  eq(T.timerLineOf(`${head}Look at the queue.`), { kind: 'scheduled', name: 'Morning triage', rest: 'Look at the queue.' }, 'the line read back gives the task and the prompt after it');
  eq(T.timerLineOf(`${PREFIX}Go on.`), { kind: 'wakeup', name: '', rest: 'Go on.' }, 'and a wake-up\'s as a wake-up');
  eq(T.timerLineOf(head.replace('\n', '\r\n') + 'x'), { kind: 'scheduled', name: 'Morning triage', rest: 'x' }, 'with a CRLF too');
  eq([T.isTimerMessage('[Scheduled task "a": typed by me]'), T.isTimerMessage('Scheduled task: hello\n'), T.isTimerMessage('hello')], [false, false, false],
    'a message is the timer\'s only when its first line is whole');
  eq([T.isTimerMessage('[Scheduled task "a": typed by me]\nhello'), T.isTimerMessage('[Wake-up set in this conversation: every hour]\nlook again'),
    T.isTimerMessage(`${PREFIX.replace('sent by its timer', 'sent by its schedule')}x`), T.isTimerMessage(`${head.replace('sent by its schedule', 'sent by its timer')}x`)], [false, false, false, false],
  'a first line with other words after the colon, as the user may type one, is not the timer\'s; nor is one with the other timer\'s words');
  eq([T.startsAsTimer('[Scheduled task "a": sent'), T.startsAsTimer('[Wake-up set in this conversation: x'), T.startsAsTimer('[Scheduled tasks are great]')], [true, true, false],
    'startsAsTimer() looks at the line\'s head');

  const sent = `${head}Look at the queue.`;

  /* ---------- the turn's owner ---------- */
  const { messageOwner, createTurnOwner } = C('host/turn-owner.js');
  eq(messageOwner({ type: 'userMessage', text: sent }), 'other', 'the turn\'s owner: a scheduled task\'s message is not the user\'s');
  const owner = createTurnOwner();
  for (const ev of [{ type: 'userMessage', text: sent }, { type: 'turnStart' }, { type: 'turnEnd' }]) owner.event(ev);
  eq(owner.byUser(), false, 'and a turn it alone started is not the user\'s');

  /* ---------- the chat page ---------- */
  const vm = C('ui/view-model.js');
  const s = vm.reduceAll([{ type: 'userMessage', text: sent, at: 1 }, { type: 'turnStart', turnId: 't1', at: 1 }], vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 1000);
  const user = s.items.find((it) => it.kind === 'user');
  eq([user.wakeup, user.scheduled, user.text, user.fired], [true, 'Morning triage', 'Look at the queue.', 'Scheduled task "Morning triage"'],
    'the chat page: a user item marked as the timer\'s, naming the task, the prompt as its text');
  eq(vm.head(s).byMessage, true, 'whose reply does not chime');
  eq(vm.WAKEUP_LINE.test(sent) && vm.WAKEUP_LINE.test(`${PREFIX}x`), true, 'WAKEUP_LINE is either first line');
  const LM = require(path.join(root, 'chat', 'media', 'line-msg.js'));
  const line = LM.lineOf(user);
  eq([line.kind, line.label, line.preview, line.tip], ['wake', 'Scheduled task "Morning triage"', 'Look at the queue.', 'Sent by the scheduled task "Morning triage", not by you'],
    'its line in the log names the task that sent it, and its hover says the task did');
  eq([LM.lineOf(user, true).label, LM.lineOf(user, true).tip], ['定时任务“Morning triage”', '这条消息由定时任务“Morning triage”发出，不是你发的'], 'in Chinese as well');
  eq(LM.lineOf({ kind: 'user', wakeup: true, fired: 'Loop woke up', text: 'x' }).label, 'Scheduled wake-up', 'a wake-up\'s line is as it was');

  /* ---------- the reply files ---------- */
  const { createReplyState } = C('host/reply-file.js');
  const r = createReplyState();
  r.take({ type: 'userMessage', text: 'first', at: 1000 });
  r.take({ type: 'userMessage', text: sent, at: 2000 });
  eq([r.state.said.map((x) => x.text), r.state.lastUserAt], [['first'], 1000], 'the reply file keeps it out of what the user said');
  const { bodyOf } = require(path.join(root, 'src', 'engines', 'codex', 'reply-unopened.js'));
  const body = bodyOf([
    { type: 'userMessage', text: 'first', at: 1000 }, { type: 'text', delta: 'one' }, { type: 'turnEnd', reason: 'endTurn', at: 1100 },
    { type: 'userMessage', text: sent, at: 2000 }, { type: 'text', delta: 'two' }, { type: 'turnEnd', reason: 'endTurn', at: 2100 },
  ]);
  eq([body && body.lastUserAt, body && body.reply], [1000, 'two'], 'and so does Codex\'s reply file of a conversation no window has open');

  /* ---------- when the user last wrote, by engine ---------- */
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  eq([S.notByUser(sent), S.byUser(sent)], [true, false], 'Claude Code: not a message the user typed');
  const ID = '00000000-5555-4666-8777-000000000002';
  const rec = (o) => `${JSON.stringify(o)}\n`;
  const userRec = (uuid, text, at) => rec({ parentUuid: null, isSidechain: false, cwd: '/w', sessionId: ID, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: text }, uuid, timestamp: at, origin: { kind: 'human' } });
  const replyRec = (uuid, parent, text, at) => rec({ parentUuid: parent, isSidechain: false, cwd: '/w', sessionId: ID, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid, timestamp: at });
  const file = path.join(tmp('timer-line-scheduled'), `${ID}.jsonl`);
  fs.writeFileSync(file, userRec('u1', 'first', '2026-12-05T10:00:00.000Z') + replyRec('a1', 'u1', 'Done.', '2026-12-05T10:00:05.000Z')
    + userRec('u2', sent, '2026-12-05T11:00:00.000Z') + replyRec('a2', 'u2', 'Looked.', '2026-12-05T11:00:05.000Z'));
  eq(new Date(S.summarize(file).lastUserAt).toISOString(), '2026-12-05T10:00:00.000Z', 'and its list keeps the time of the user\'s own message');
  const { ownWords } = require(path.join(root, 'src', 'engines', 'codex', 'session-list.js'));
  eq([ownWords(sent), ownWords(`${PREFIX}x`), ownWords('first')], [false, false, true], 'Codex: neither timer\'s message is the user\'s own words');
  const { isTowerTurn } = C('opencode/tower-turns.js');
  eq([isTowerTurn(sent), isTowerTurn(`${PREFIX}x`), isTowerTurn('first')], [true, true, false], 'OpenCode: both are Agent Tower\'s turns');

  /* ---------- titles ---------- */
  const retitle = C('host/retitle.js');
  eq([retitle.typedMessage({ type: 'userMessage', text: sent }), retitle.typedMessage({ type: 'userMessage', text: `${PREFIX}x` }), retitle.typedMessage({ type: 'userMessage', text: 'first' })],
    [false, false, true], 'a title is not made from a timer\'s message');
  eq([retitle.typedByUser(sent), retitle.typedByUser('first')], [false, true], 'nor is a timer\'s message the latest the user typed before a rename');

  /* ---------- the host's copy ---------- */
  const { COPIED } = require(path.join(root, 'src', 'agent-host', 'install.js'));
  eq(COPIED.includes('chat/src/timer-line.js'), true, 'the host\'s copy carries the module');
};
