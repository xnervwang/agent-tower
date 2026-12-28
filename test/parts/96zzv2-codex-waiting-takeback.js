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
 * Where the app-server has a queue that would not take a message, the message waits in the conversation too, and
 * waiting() says how many of the messages in Codex's queue were sent before it (ahead): those the conversation queued
 * before it, and those it did not queue itself, there before it opened; not those it queued after. With stand-in
 * app-servers that start turns and never end them.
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

  {
    /* Codex's queue takes the first and third messages queued and not the second and fourth (an error other than having
       no queue); it lists one more, queued before the conversation opened. */
    const takes = [true, false, true, false];
    const added = [{ id: 'qs-0', clientUserMessageId: '01a2dddd-0000-7000-8000-0000000000f0', input: [{ type: 'text', text: 'there before' }] }];
    const server2 = {
      pid: 2,
      request: async (method, params) => {
        if (method === 'turn/start') return { turn: { id: 'turn-2', status: 'inProgress' } };
        if (method === 'thread/queue/add') {
          if (!takes.shift()) throw new Error('the queue is busy');
          added.push({ id: `qs-${added.length}`, clientUserMessageId: params.clientUserMessageId, input: params.input });
          return {};
        }
        if (method === 'thread/queue/list') return { data: added.map((x) => ({ ...x })) };
        return {};
      },
    };
    const two = createConversation({ server: server2, thread: { id: '01a2dddd-0000-7000-8000-000000000003', cwd: '/w' }, channel: 'Test', channels: () => ['Test'] });
    two.send('running');
    for (let i = 0; i < 100 && two.turnRunning !== true; i++) await wait(10);
    const tried = () => 4 - takes.length;
    const sent = [];
    for (const words of ['queued first', 'waits after one queued', 'queued second', 'waits after two queued']) {
      const n = tried();
      sent.push(two.send(words));
      for (let i = 0; i < 100 && tried() === n; i++) await wait(10);
      await wait(20);
    }
    for (let i = 0; i < 100 && two.queued().items.length < 3; i++) await wait(10);
    eq(two.queued().items.map((q) => q.text), ['there before', 'queued first', 'queued second'], 'Codex\'s queue has the two it took, after the one there before');
    eq((two.waiting() || []).map((m) => [m.text, m.ahead]), [['waits after one queued', 2], ['waits after two queued', 3]],
      'the two it did not take wait in the conversation, each with how many in Codex\'s queue were sent before it');
    await two.abort();
    await wait(50);
    two.dispose();
    void sent;
  }
};
