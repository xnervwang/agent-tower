// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the readers of a conversation's messages tell a wake-up's message from the user's words, as each did before the
 * first line of a scheduled task's message joined it: the turn's owner, the chat page's item, the reply file, the
 * OpenCode and Codex lists of when the user last wrote, Codex's reply file of an unopened conversation; and that the
 * Claude Code list does not count a timer's message as the user's last one, which it did once.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const C = (f) => require(path.join(root, 'chat', 'src', f));
  const { PREFIX, wakeupMessage } = require(path.join(root, 'src', 'engines', 'codex', 'wakeup.js'));
  const { messageOwner } = C('host/turn-owner.js');
  const { WAKEUP_LINE } = C('ui/view-model.js');
  const { createReplyState } = C('host/reply-file.js');
  const { isTowerTurn, WAKEUP_PREFIX } = C('opencode/tower-turns.js');
  const { bodyOf } = require(path.join(root, 'src', 'engines', 'codex', 'reply-unopened.js'));
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));

  const woke = `${PREFIX}Look at the queue.`;
  eq(WAKEUP_PREFIX, PREFIX, 'OpenCode\'s wake-up begins with the words of Codex\'s');
  eq(wakeupMessage(woke), { prompt: 'Look at the queue.' }, 'a wake-up\'s message is known by its first line, its prompt after it');
  eq(wakeupMessage('Look at the queue.'), null, 'and a message without it is not one');
  eq([messageOwner({ type: 'userMessage', text: woke }), messageOwner({ type: 'userMessage', text: 'Look at the queue.' })], ['other', 'user'],
    'the turn\'s owner: a wake-up\'s message is not the user\'s, a typed one is');
  eq([WAKEUP_LINE.test(woke), WAKEUP_LINE.test('Look at the queue.')], [true, false], 'the chat page knows the wake-up\'s first line');
  eq([isTowerTurn(woke), isTowerTurn('Look at the queue.')], [true, false], 'OpenCode leaves a wake-up out of when the user last wrote');

  const r = createReplyState();
  r.take({ type: 'userMessage', text: 'first', at: 1000 });
  r.take({ type: 'userMessage', text: woke, at: 2000 });
  eq([r.state.said.map((s) => s.text), r.state.lastUserAt], [['first'], 1000], 'the reply file keeps a wake-up out of what the user said');

  const body = bodyOf([
    { type: 'userMessage', text: 'first', at: 1000 }, { type: 'text', delta: 'one' }, { type: 'turnEnd', reason: 'endTurn', at: 1100 },
    { type: 'userMessage', text: woke, at: 2000 }, { type: 'text', delta: 'two' }, { type: 'turnEnd', reason: 'endTurn', at: 2100 },
  ]);
  eq(body && body.lastUserAt, 1000, 'Codex\'s reply file of an unopened conversation leaves a wake-up out as well');

  /* Claude Code's list: a timer's message is not the user's last message. */
  const ID = '00000000-5555-4666-8777-000000000001';
  const line = (o) => `${JSON.stringify(o)}\n`;
  const user = (uuid, text, at) => line({ parentUuid: null, isSidechain: false, cwd: '/w', sessionId: ID, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: text }, uuid, timestamp: at, origin: { kind: 'human' } });
  const reply = (uuid, parent, text, at) => line({ parentUuid: parent, isSidechain: false, cwd: '/w', sessionId: ID, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid, timestamp: at });
  const file = path.join(tmp('timer-line-claude'), `${ID}.jsonl`);
  fs.writeFileSync(file, user('u1', 'first', '2026-12-05T10:00:00.000Z') + reply('a1', 'u1', 'Done.', '2026-12-05T10:00:05.000Z')
    + user('u2', woke, '2026-12-05T11:00:00.000Z') + reply('a2', 'u2', 'Looked.', '2026-12-05T11:00:05.000Z'));
  eq(new Date(S.summarize(file).lastUserAt).toISOString(), '2026-12-05T10:00:00.000Z', 'Claude Code\'s list: the user last wrote before the wake-up\'s message');
  eq([S.notByUser(woke), S.notByUser('first')], [true, false], 'and it takes the wake-up\'s message for one the user did not type');
};
