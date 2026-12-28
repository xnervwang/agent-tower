// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The account methods for the stand-in app-server (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA), for the checks of
 * src/engines/codex/account.js.
 *
 * account/read, account/rateLimits/read and account/usage/read answer with the `account`, `rateLimits` and `usage` of
 * the fake's account state: the JSON of FAKE_CODEX_ACCOUNT_STATE at first, changed by fake/account. A part given as
 * { error: <message> } fails with that message, as Codex does for the rate limits and the token use of a sign-in that is
 * not a ChatGPT account. Without a state, the account is an API key, and the other two fail that way. A
 * rateLimits/read for a thread (with a threadId) answers with the state's `threadRateLimits` when it has one, as Codex
 * reads the thread's model provider then, and with `rateLimits` otherwise.
 *
 * fake/account { account?, rateLimits?, usage?, threadRateLimits? } replaces those parts of the state; fake/notify
 * { method, params } sends that notification. Both answer {}.
 */
const NO_CODEX_ACCOUNT = 'codex account authentication required to read rate limits';
const NO_CODEX_USAGE = 'codex account authentication required to read token usage';

const state = {
  account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true },
  rateLimits: { error: NO_CODEX_ACCOUNT },
  usage: { error: NO_CODEX_USAGE },
  ...(process.env.FAKE_CODEX_ACCOUNT_STATE ? JSON.parse(process.env.FAKE_CODEX_ACCOUNT_STATE) : {}),
};

function answer(part, fake) {
  const v = state[part];
  if (v && typeof v === 'object' && typeof v.error === 'string') fake.fail(v.error);
  else fake.reply(v);
  return true;
}

module.exports = {
  handle(method, params, fake) {
    switch (method) {
      case 'account/read': return answer('account', fake);
      case 'account/rateLimits/read': return answer(params && params.threadId && state.threadRateLimits ? 'threadRateLimits' : 'rateLimits', fake);
      case 'account/usage/read': return answer('usage', fake);
      case 'fake/account':
        for (const k of ['account', 'rateLimits', 'usage', 'threadRateLimits']) if (params && k in params) state[k] = params[k];
        fake.reply({});
        return true;
      case 'fake/notify':
        fake.send({ method: params.method, params: params.params || {} });
        fake.reply({});
        return true;
      default: return false;
    }
  },
};
