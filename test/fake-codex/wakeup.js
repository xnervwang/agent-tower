// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the wake-up checks (test/parts/96e-codex-wakeup.js) need of the stand-in app-server
 * (test/fake-codex-app-server.js), loaded through FAKE_CODEX_EXTRA:
 *   a turn whose message is "hold"   starts and stays in progress until test/finish ends it as completed, or
 *                                    turn/interrupt ends it as interrupted
 *   test/finish { threadId }         ends that thread's held turn
 *   thread/delete                    answers, then sends thread/deleted for the thread, as Codex does
 */
const held = new Map();

const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
const turnOf = (id, status) => ({ id, items: [], status, error: null });

function end(fake, threadId, status) {
  const turnId = held.get(threadId);
  if (!turnId) return;
  held.delete(threadId);
  fake.send({ method: 'turn/completed', params: { threadId, turn: turnOf(turnId, status) } });
}

function handle(method, params, fake) {
  if (method === 'turn/start' && textOf(params) === 'hold') {
    const turnId = `held-${fake.uuid()}`;
    held.set(params.threadId, turnId);
    fake.reply({ turn: turnOf(turnId, 'inProgress') });
    setImmediate(() => fake.send({ method: 'turn/started', params: { threadId: params.threadId, turnId, turn: turnOf(turnId, 'inProgress') } }));
    return true;
  }
  if (method === 'turn/interrupt' && held.get(params.threadId) === params.turnId) {
    fake.reply({});
    end(fake, params.threadId, 'interrupted');
    return true;
  }
  if (method === 'test/finish') {
    fake.reply({});
    end(fake, params.threadId, 'completed');
    return true;
  }
  if (method === 'thread/delete') {
    fake.reply({});
    fake.send({ method: 'thread/deleted', params: { threadId: params.threadId } });
    return true;
  }
  return false;
}

module.exports = { handle };
