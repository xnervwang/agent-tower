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
 *
 * And a sign-in in a terminal, as Codex's login there: with FAKE_CODEX_AUTHROW_SIGNIN, a file, the stand-in started
 * with the argument login (the program Sign In runs in its terminal) writes that file; once it is there, account/read
 * of any stand-in of the channel answers an API key sign-in, and none of them says so, as Codex's app-server takes in a
 * login made outside it without an account/updated.
 */
const fs = require('fs');

const MESSAGE = 'unexpected status 401 Unauthorized: Missing bearer or basic authentication in header';
const SIGNED_IN = process.env.FAKE_CODEX_AUTHROW_SIGNIN || '';

if (SIGNED_IN && process.argv.slice(2).includes('login')) {
  try { fs.writeFileSync(SIGNED_IN, 'apiKey\n'); } catch (_) { /* the step sees no sign-in */ }
}

function handle(method, p, fake) {
  if (method === 'account/read' && SIGNED_IN && fs.existsSync(SIGNED_IN)) {
    fake.reply({ account: { type: 'apiKey' }, requiresOpenaiAuth: true, userId: null });
    return true;
  }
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
