// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation closed while messages wait for their turn in its own queue (src/engines/codex/conversation.js):
 * a message sent to queue while a turn runs, where the app-server has no queue of its own, waits in the conversation's
 * queue; dispose() resolves its send() with null, as it does the ones in Codex's queue, so that whoever sent it hears
 * at once that it was not taken. With a stand-in app-server that starts turns and never ends them.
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
      return {};
    },
  };
  const conv = createConversation({ server, thread: { id: '01a2dddd-0000-7000-8000-000000000001', cwd: '/w' }, channel: 'Test', channels: () => ['Test'] });
  const PENDING = Symbol('pending');
  const settled = (p) => Promise.race([p.then((v) => v), wait(300).then(() => PENDING)]);

  const first = conv.send('first');
  for (let i = 0; i < 100 && conv.turnRunning !== true; i++) await wait(10);
  const second = conv.send('second', { followUp: 'queue' });
  const waiting = await settled(second) === PENDING;
  eq([conv.turnRunning, asked.filter((m) => m === 'turn/start').length, asked.includes('thread/queue/add'), waiting], [true, 1, true, true],
    'a message sent to queue while a turn runs, with no queue of the app-server\'s own, waits in the conversation\'s');
  conv.dispose();
  eq(await settled(second), null, 'once the conversation is closed, its send() resolves with null: it was not taken');
  void first;
};
