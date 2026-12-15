// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) for a turn stopped at the account's usage limit
 * (test/parts/96zzb-codex-gap9-engine.js), as Codex 0.177.4 ends one: turn/completed failed with codexErrorInfo
 * usageLimitExceeded and Codex's own message.
 *
 * The text of the message that starts a turn:
 *   "usage limit"   fails that way at once
 * FAKE_CODEX_USAGE_ACCOUNT, when set, is the JSON of { account, rateLimits } that account/read and
 * account/rateLimits/read answer with (the account of a ChatGPT sign-in and its limits); without it the stand-in's
 * own answers stand.
 */
const MESSAGE = 'You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again later.';

function handle(method, p, fake) {
  const given = process.env.FAKE_CODEX_USAGE_ACCOUNT ? JSON.parse(process.env.FAKE_CODEX_USAGE_ACCOUNT) : null;
  if (given && method === 'account/read') { fake.reply({ account: given.account, requiresOpenaiAuth: true }); return true; }
  if (given && method === 'account/rateLimits/read') { fake.reply({ rateLimits: given.rateLimits, rateLimitsByLimitId: null }); return true; }
  if (method !== 'turn/start') return false;
  const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
  if (text !== 'usage limit') return false;
  const turnId = `turn-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  setImmediate(() => {
    const n = (m, params) => fake.send({ method: m, params: { threadId: p.threadId, turnId, ...params } });
    n('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    n('turn/completed', { turn: { id: turnId, items: [], status: 'failed', error: { message: MESSAGE, codexErrorInfo: 'usageLimitExceeded', additionalDetails: null } } });
  });
  return true;
}

module.exports = { handle, MESSAGE };
