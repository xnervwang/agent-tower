// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that the checks of a name for a conversation added
 * from elsewhere use (src/engines/codex/added-title.js): Codex's notifications of threads this engine did not start, as a
 * check gives them.
 *   test/notify { notes }       answers {}, then sends each of `notes` ({ method, params }) in order
 *   test/readable { thread }    thread/read of thread.id answers with `thread` from then on
 */
const readable = new Map();

function handle(method, p, fake) {
  if (method === 'test/notify') {
    fake.reply({});
    for (const n of Array.isArray(p.notes) ? p.notes : []) fake.send({ method: n.method, params: n.params });
    return true;
  }
  if (method === 'test/readable') {
    readable.set(p.thread.id, p.thread);
    fake.reply({});
    return true;
  }
  if (method === 'thread/read' && readable.has(p.threadId)) {
    fake.reply({ thread: readable.get(p.threadId) });
    return true;
  }
  return false;
}

module.exports = { handle };
