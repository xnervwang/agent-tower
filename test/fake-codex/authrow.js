// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) for a turn Codex fails because it is not signed
 * in, as Codex ends one after its sign-in is gone: turn/completed failed with codexErrorInfo unauthorized and the
 * server's 401.
 *
 * The text of the message that starts a turn:
 *   "after log out"   fails that way at once
 */
const MESSAGE = 'unexpected status 401 Unauthorized: Missing bearer or basic authentication in header';

function handle(method, p, fake) {
  if (method !== 'turn/start') return false;
  const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
  if (text !== 'after log out') return false;
  const turnId = `turn-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  setImmediate(() => {
    const n = (m, params) => fake.send({ method: m, params: { threadId: p.threadId, turnId, ...params } });
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error: { message: MESSAGE, codexErrorInfo: 'unauthorized', additionalDetails: null } } });
  });
  return true;
}

module.exports = { handle, MESSAGE };
