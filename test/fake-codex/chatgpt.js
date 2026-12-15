// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What only a ChatGPT sign-in has, for the stand-in app-server (test/fake-codex-app-server.js, FAKE_CODEX_EXTRA), for
 * test/parts/96y-codex-chatgpt.js. Each answer has the shape Codex 0.177's app-server schema gives it
 * (`codex app-server generate-json-schema --experimental`); nothing here signs in or reaches OpenAI.
 *
 * The state is the JSON of FAKE_CODEX_CHATGPT_STATE at first, { account, rateLimits, usage, models, config }, and
 * fake/chatgpt { ...parts } replaces those parts:
 *   account/read                         `account` (GetAccountResponse)
 *   account/rateLimits/read              `rateLimits` (GetAccountRateLimitsResponse); with excludeResetCreditDetails the
 *                                        reset credits keep their count and lose their details, as the schema says
 *   account/usage/read                   `usage` (GetAccountTokenUsageResponse)
 *   account/rateLimitResetCredit/consume redeems the credit named, or the first available one: it resets the windows of
 *                                        the main limit, sends account/rateLimits/updated and answers `reset`; the same
 *                                        idempotency key again answers `alreadyRedeemed`, none available `noCredit`
 *   account/logout                       signs out: no account, no limits or token use, and account/updated with no
 *                                        auth mode
 *   configRequirements/read              `requirements` (ConfigRequirementsReadResponse), when the state has it
 *   model/list                           `models`, when the state has them
 *   config/read                          `config`, when the state has it
 *   config/batchWrite                    sets each edit's dotted key path in `config` ("default" is kept as written)
 *   thread/settings/update               answers {} and sends thread/settings/updated with the service tier asked for
 *   fake/elicit { threadId, params }     sends mcpServer/elicitation/request and answers with the reply it got
 *   fake/notify { method, params }       sends that notification
 * A part given as { error: <message> } fails with that message, as Codex does for the rate limits and the token use of
 * a sign-in that is not a ChatGPT account.
 */
const NO_LIMITS = 'codex account authentication required to read rate limits';
const NO_USAGE = 'codex account authentication required to read token usage';

const state = { ...(process.env.FAKE_CODEX_CHATGPT_STATE ? JSON.parse(process.env.FAKE_CODEX_CHATGPT_STATE) : {}) };
const redeemed = new Set();

function answer(v, fake) {
  if (v && typeof v === 'object' && typeof v.error === 'string') fake.fail(v.error);
  else fake.reply(v);
  return true;
}

function setPath(obj, keyPath, value) {
  const parts = String(keyPath).split('.');
  let at = obj;
  for (const p of parts.slice(0, -1)) {
    if (!at[p] || typeof at[p] !== 'object') at[p] = {};
    at = at[p];
  }
  if (value === null) delete at[parts[parts.length - 1]];
  else at[parts[parts.length - 1]] = value;
}

function consume(params, fake) {
  const key = String((params && params.idempotencyKey) || '');
  if (!key) return fake.fail('Invalid request: missing field `idempotencyKey`');
  if (redeemed.has(key)) return fake.reply({ outcome: 'alreadyRedeemed' });
  const rl = state.rateLimits;
  const summary = rl && rl.rateLimitResetCredits;
  const list = summary && Array.isArray(summary.credits) ? summary.credits : [];
  const credit = params.creditId ? list.find((c) => c.id === params.creditId && c.status === 'available') : list.find((c) => c.status === 'available');
  if (!credit) return fake.reply({ outcome: 'noCredit' });
  credit.status = 'redeemed';
  summary.availableCount = Math.max(0, summary.availableCount - 1);
  redeemed.add(key);
  const main = rl.rateLimits;
  for (const k of ['primary', 'secondary']) if (main[k]) main[k] = { ...main[k], usedPercent: 0 };
  if (rl.rateLimitsByLimitId && rl.rateLimitsByLimitId[main.limitId || 'codex']) rl.rateLimitsByLimitId[main.limitId || 'codex'] = main;
  fake.reply({ outcome: 'reset' });
  fake.send({ method: 'account/rateLimits/updated', params: { rateLimits: { limitId: main.limitId || 'codex', primary: main.primary, secondary: main.secondary } } });
  return true;
}

module.exports = {
  handle(method, params, fake) {
    switch (method) {
      case 'account/read': return 'account' in state ? answer(state.account, fake) : false;
      case 'account/rateLimits/read': {
        if (!('rateLimits' in state)) return false;
        const rl = state.rateLimits;
        if (rl && typeof rl.error === 'string') return answer(rl, fake);
        const summary = rl.rateLimitResetCredits;
        const out = params && params.excludeResetCreditDetails && summary ? { ...rl, rateLimitResetCredits: { availableCount: summary.availableCount, credits: null } } : rl;
        return answer(JSON.parse(JSON.stringify(out)), fake);
      }
      case 'account/usage/read': return 'usage' in state ? answer(state.usage, fake) : false;
      case 'account/rateLimitResetCredit/consume': consume(params, fake); return true;
      case 'account/logout':
        state.account = { account: null, requiresOpenaiAuth: true, userId: null };
        state.rateLimits = { error: NO_LIMITS };
        state.usage = { error: NO_USAGE };
        fake.reply({});
        fake.send({ method: 'account/updated', params: { authMode: null, planType: null } });
        return true;
      case 'configRequirements/read': return state.requirements ? answer(state.requirements, fake) : false;
      case 'model/list': return state.models ? answer({ data: state.models, nextCursor: null }, fake) : false;
      case 'config/read': return state.config ? answer({ config: state.config, origins: {}, layers: null }, fake) : false;
      case 'config/batchWrite':
        state.config = state.config || {};
        for (const e of (params && params.edits) || []) setPath(state.config, e.keyPath, e.value);
        return answer({ status: 'ok', version: '1', filePath: '/home/u/.codex/config.toml', overriddenMetadata: null }, fake);
      case 'thread/settings/update':
        fake.reply({});
        if (params && 'serviceTier' in params) {
          fake.send({ method: 'thread/settings/updated', params: { threadId: params.threadId, threadSettings: { model: 'gpt-test', modelProvider: 'openai',
            serviceTier: params.serviceTier, approvalPolicy: 'on-request', approvalsReviewer: 'user', cwd: '/w', sandboxPolicy: { type: 'readOnly', networkAccess: false },
            collaborationMode: { mode: 'default', settings: { model: 'gpt-test', reasoning_effort: null, developer_instructions: null } } } } });
        }
        return true;
      case 'fake/chatgpt':
        for (const [k, v] of Object.entries(params || {})) state[k] = v;
        fake.reply({});
        return true;
      case 'fake/elicit':
        fake.ask('mcpServer/elicitation/request', params.params).then((r) => fake.reply(r || null));
        return true;
      case 'fake/notify':
        fake.send({ method: params.method, params: params.params || {} });
        fake.reply({});
        return true;
      default: return false;
    }
  },
};
