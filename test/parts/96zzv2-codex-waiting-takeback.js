// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The messages that wait in a Codex conversation itself for the next turn (src/engines/codex/conversation.js): where
 * the app-server has no queue of its own, a message sent to queue while a turn runs, and one sent to steer that Codex
 * would not take into the turn, wait in the conversation. waiting() lists them, oldest first, with the words and what
 * went with them, and takeBackWaiting() takes one back before its turn starts, its send() resolving with null, as a
 * newer conversation host takes them over as it stops the one they wait in (src/agent-host/host.js takeBackQueued()).
 * With a stand-in app-server that starts turns and never ends them.
 */
const path = require('path');

module.exports = async ({ eq, root, wait }) => {
  const { createConversation } = require(path.join(root, 'src', 'engines', 'codex', 'conversation.js'));
  const asked = [];
  const server = {
    pid: 1,
    request: async (method) => {
      asked.push(method);
      if (method === 'turn/start') return { turn: { id: 'turn-1', status: 'inProgress' } };
      if (method === 'thread/queue/add') { const e = new Error('Method not found'); e.code = -32601; throw e; }
      if (method === 'turn/steer') throw new Error('no turn to steer into');
      return {};
    },
  };
  const conv = createConversation({ server, thread: { id: '01a2dddd-0000-7000-8000-000000000002', cwd: '/w' }, channel: 'Test', channels: () => ['Test'] });
  const PENDING = Symbol('pending');
  const settled = (p) => Promise.race([p.then((v) => v), wait(300).then(() => PENDING)]);
  const files = [{ path: '/w/notes.txt', name: 'notes.txt' }];

  const first = conv.send('first');
  for (let i = 0; i < 100 && conv.turnRunning !== true; i++) await wait(10);
  const second = conv.send('second', { followUp: 'queue', files });
  for (let i = 0; i < 100 && !asked.includes('thread/queue/add'); i++) await wait(10);
  await wait(20);
  const third = conv.send('third', { followUp: 'steer' });
  for (let i = 0; i < 100 && !asked.includes('turn/steer'); i++) await wait(10);
  eq([await settled(second) === PENDING, await settled(third) === PENDING], [true, true], 'with no queue of the app-server\'s own, both messages wait in the conversation');
  const list = typeof conv.waiting === 'function' ? conv.waiting() : null;
  eq(list && list.map((m) => [m.text, typeof m.messageId === 'string' && !!m.messageId, m.extra && m.extra.followUp]), [['second', true, 'queue'], ['third', true, 'steer']],
    'waiting() lists them, oldest first, each by an id and with what went with it');
  eq(list && list[0].extra.files, files, 'the files a message named go with it');
  eq(conv.queued(), { items: [] }, 'Codex\'s own queue has neither');
  const taken = typeof conv.takeBackWaiting === 'function' ? await conv.takeBackWaiting(list[0].messageId) : null;
  eq([taken, await settled(second)], [true, null], 'takeBackWaiting() takes the first one back, and its send() resolves with null');
  eq(conv.waiting().map((m) => m.text), ['third'], 'the other one waits on');
  eq(await conv.takeBackWaiting(list[0].messageId), false, 'one taken back already is not taken back again');
  eq(await conv.takeBackWaiting(conv.waiting()[0].messageId), true, 'nor is the other one left once taken back');
  eq([conv.waiting(), await settled(third)], [[], null], 'and nothing waits any more');
  await conv.abort();
  await wait(50);
  eq(asked.filter((m) => m === 'turn/start').length, 1, 'no turn starts for a message taken back');
  conv.dispose();
  void first;
};
