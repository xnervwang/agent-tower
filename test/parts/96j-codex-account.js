// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's part of Account & usage (src/engines/codex/account.js): the sign-in, the rate-limit windows and the
 * tokens Codex reports for each channel's account, and the figures of the conversation in front, against the stand-in
 * app-server with test/fake-codex/account.js answering the account methods. The engine's clock is the checks' own, so
 * that "a minute later" is a step of it rather than a wait.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const account = require(path.join(dir, 'account.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'account.js');

  const rowsOf = (v) => ((v && v.rows) || []).map((r) => `${r.label}: ${r.value}`);
  const barsOf = (v) => ((v && v.bars) || []).map((b) => `${b.label} ${b.percent}% ${b.resetsAt}`);
  const linksOf = (v) => ((v && v.links) || []).map((l) => `${l.label} -> ${l.command}`);
  const reads = (log, method) => readJsonLines(log)
    .filter((r) => r.method === method).length;
  /* The next onDidChangeAccountInfo, or 'no change' when none comes in 15 seconds, which fails the check that waits. */
  const next = (engine) => new Promise((resolve) => {
    let d = null;
    const timer = setTimeout(() => { if (d) d.dispose(); resolve('no change'); }, 15000);
    d = engine.onDidChangeAccountInfo(() => { clearTimeout(timer); d.dispose(); resolve('changed'); });
  });

  /* A day in UTC, and a ChatGPT account with two windows of the main limit, a second limit and token use. */
  const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
  const main = { limitId: 'codex', limitName: null, planType: 'pro', rateLimitReachedType: null, credits: null,
    primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: 1797700000 } };
  const spark = { limitId: 'codex_spark', limitName: 'Spark', primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 1797201000 }, secondary: null };
  const chatgpt = {
    account: { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'pro', workspaceName: null }, requiresOpenaiAuth: true, userId: 'user-1' },
    rateLimits: { rateLimits: main, rateLimitsByLimitId: { codex: main, codex_spark: spark }, ordinaryUsageAllowed: true },
    usage: { summary: { lifetimeTokens: 52340000 }, dailyUsageBuckets: [{ startDate: '2026-12-12', tokens: 900 }, { startDate: '2026-12-13', tokens: 123456 }] },
  };

  /* ── the figures, from a reading ── */
  {
    eq(['300', 290, 10080, 43200, 2880, 120, 45, 0, null].map(account.windowName), ['5h', '5h', 'Weekly', 'Monthly', '2-day', '2h', '45m', 'Limit', 'Limit'],
      'a window is named by its length as Codex names it, with Codex\'s leeway for five hours, a week and a month');
    eq(['pro', 'team', 'edu_plus', 'unknown', '', null].map(account.planName), ['Pro', 'Business', 'Edu Plus', '', '', ''],
      'a plan is named as Codex names it, an unlisted one by its capitalised parts, and an unknown one not at all');
    eq(account.mergeLimits({ planType: 'pro', primary: { usedPercent: 1 }, secondary: { usedPercent: 2 } }, { planType: null, primary: { usedPercent: 5 }, secondary: null }),
      { planType: 'pro', primary: { usedPercent: 5 }, secondary: { usedPercent: 2 } },
      'a sparse update replaces the windows it gives and leaves what it gives as null');

    const view = (st, more = {}) => account.viewOf({ state: { read: true, ...st }, today: '2026-12-13', ...more });
    eq([rowsOf(account.viewOf({ state: { read: false } })), rowsOf(account.viewOf({ state: { read: false, failed: 'codex was not found' } }))],
      [['Sign-in: Not known yet'], ['Sign-in: Not known yet']], 'before Codex has answered, or when it could not be asked, the sign-in is not known yet, as in Codex\'s own list block');
    const signedOut = view({ account: null, requiresOpenaiAuth: true });
    eq([rowsOf(signedOut), linksOf(signedOut), rowsOf(view({ account: null, requiresOpenaiAuth: false })), linksOf(view({ account: null, requiresOpenaiAuth: false }))],
      [['Sign-in: Not signed in'], ['Sign in -> agentTower.chat.signIn'], ['Sign-in: Not needed'], []],
      'no account is "Not signed in" with a Sign in link when Codex needs an OpenAI sign-in, and "Not needed" with no link when its provider does not');
    eq([view({ account: null, requiresOpenaiAuth: true }, { channel: 'Work' }).links, view({ account: { type: 'apiKey' } }, { channel: 'Work' }).links],
      [[{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['codex', 'Work'] }], [{ label: 'Log out', command: 'agentTower.chat.logOutOfCodex', arguments: ['Work'] }]],
      'with more than one channel, Sign in and Log out name the channel of the part');
    eq(['chatgpt', 'apiKey', 'amazonBedrock', 'gcp'].map((type) => linksOf(view({ account: { type }, requiresOpenaiAuth: type === 'chatgpt' || type === 'apiKey' }))),
      [['Log out -> agentTower.chat.logOutOfCodex'], ['Log out -> agentTower.chat.logOutOfCodex'], [], []],
      'a ChatGPT account or an API key has Log out, as Claude Code\'s part has it for a claude.ai account; Amazon Bedrock and Google Cloud have none');
    eq(linksOf(view({ account: null, requiresOpenaiAuth: false, provider: { id: 'amazon-bedrock', name: 'Amazon Bedrock', region: 'us-west-2' } })), [],
      'a provider that takes no OpenAI sign-in has no link');
    eq(['apiKey', 'amazonBedrock', 'gcp', 'somethingNew'].map((type) => rowsOf(view({ account: { type }, provider: { id: 'amazon-bedrock', name: 'Amazon Bedrock', region: 'us-west-2' } }))),
      [['Sign-in: API key'], ['Sign-in: Amazon Bedrock'], ['Sign-in: Google Cloud Vertex AI'], ['Sign-in: Signed in']],
      'an API key, Amazon Bedrock, Google Cloud and a sign-in of a kind not known here each have their Sign-in line, with no region after it');
    eq([rowsOf(view({ account: { type: 'chatgpt', email: null, planType: 'unknown', workspaceName: 'Research' } })),
      rowsOf(view({ account: { type: 'chatgpt', email: 'a@example.com', planType: 'plus', workspaceName: 'Research' } }))],
    [['Sign-in: ChatGPT'], ['Email: a@example.com', 'Plan: Plus']],
    'a ChatGPT sign-in shows its email, or ChatGPT without one, and its plan when known, and no workspace');
    const full = view({ account: chatgpt.account.account, limits: main, byId: chatgpt.rateLimits.rateLimitsByLimitId, allowed: true, usage: chatgpt.usage });
    eq([rowsOf(full), barsOf(full), full.bars.map((b) => b.tooltip), full.rows.map((r) => r.tooltip)],
      [['Email: someone@example.com', 'Plan: Pro', 'Tokens today: 123,456', 'Tokens in all: 52,340,000'],
        ['5h limit 42% 1797200000000', 'Weekly limit 7% 1797700000000'], [undefined, undefined], [undefined, undefined, undefined, undefined]],
      'each window of the main limit is a "<window> limit" bar with its share used and when it resets, and Codex\'s count of today\'s tokens and all of them are exact rows, with no tooltips and no other limit');
    eq(barsOf(view({ account: { type: 'chatgpt' }, limits: { limitId: 'codex', primary: { usedPercent: 5, windowDurationMins: null, resetsAt: 0 } } })), ['Limit 5% 0'],
      'a window with no length is a bar named Limit');
    eq([rowsOf(view({ account: { type: 'apiKey' }, limits: { ...main, rateLimitReachedType: 'rate_limit_reached' } })),
      rowsOf(view({ account: { type: 'apiKey' }, limits: main, allowed: false })),
      rowsOf(view({ account: { type: 'chatgpt', email: 'a@example.com', planType: 'pro' }, limits: { ...main, rateLimitReachedType: 'workspace_member_credits_depleted', spendControlReached: true,
        credits: { hasCredits: true, unlimited: false, balance: '12.50' } }, resets: { availableCount: 2 } }))],
    [['Sign-in: API key'], ['Sign-in: API key'], ['Email: a@example.com', 'Plan: Pro']],
    'a limit reached, included usage Codex does not allow now, a spend cap reached, the credit balance and the resets available are no rows, as in Codex\'s list block');
    const capped = view({ account: { type: 'apiKey' }, limits: { limitId: 'codex', individualLimit: { limit: '50', used: '40', remainingPercent: 20, resetsAt: 1797300000, unit: 'usd' } } });
    eq(barsOf(capped), [], 'a spend cap is no bar');

    /* A model provider's own spend this month, as a gateway reports it. The engine's helpers are looked up so that a
       build without them fails these checks rather than ending the part. */
    const helper = (name, none) => (typeof account[name] === 'function' ? account[name] : () => none);
    const providerSpendOf = helper('providerSpendOf', undefined);
    const usageConfigOf = helper('usageConfigOf', null);
    const usesProviderUsage = helper('usesProviderUsage', undefined);
    const used = (sp) => (sp ? sp.used : undefined);
    const gatewayRead = (used, left, more = {}) => ({ accountId: null, rateLimits: { limitId: 'gateway', limitName: 'Acme gateway', normalModelSlug: null, primary: null, secondary: null,
      credits: null, individualLimit: { unit: 'usd', limit: '5.00', used, remainingPercent: left, resetsAt: 1798000000 }, spendControlReached: false, planType: null,
      rateLimitReachedType: null, ...more } });
    eq(providerSpendOf(gatewayRead('3.35', 33)),
      { provider: 'gateway', name: 'Acme gateway', used: '$3.35', limit: '$5.00', unlimited: false, remainingPercent: 33, usedPercent: 67, resetsAt: 1798000000000, reached: false },
      'a provider\'s spend is taken as Codex\'s page takes it: its limit\'s id and name, the amounts in US dollars, the share left and used, when it resets and whether it is reached');
    eq([providerSpendOf({ ...gatewayRead('3.35', 33), accountId: 'acct-1' }), providerSpendOf(gatewayRead('3.35', 33, { spendControlReached: null })),
      providerSpendOf(gatewayRead('3.35', 33, { individualLimit: { unit: 'credit', limit: '500', used: '335', remainingPercent: 33, resetsAt: 1798000000 } })),
      providerSpendOf(gatewayRead('3.35', 33, { limitId: null })), providerSpendOf(null)],
    [null, null, null, null, null], 'an answer for a ChatGPT account, one that does not say whether the limit is reached, a limit in credits or one with no id is no provider\'s spend');
    const free = providerSpendOf(gatewayRead('1.005', 100, { individualLimit: { unit: 'usd', limit: 'unlimited', used: '1.005', remainingPercent: 100, resetsAt: 1798000000 } })) || {};
    eq([free.used, free.limit, free.unlimited, used(providerSpendOf(gatewayRead('0.001234', 99))), used(providerSpendOf(gatewayRead('0', 100)))],
      ['$1.01', '', true, '$0.00123', '$0.00'], 'an amount has two decimals, three significant digits below a cent, and no limit is unlimited');
    eq([['test', null], ['openai', { modelProvider: '', ownOpenai: false }], ['', { modelProvider: 'gateway', ownOpenai: false }], ['', { modelProvider: '', ownOpenai: true }],
      ['', null], ['openai', { modelProvider: 'gateway', ownOpenai: false }], ['', usageConfigOf({ model_provider: 'openai', model_providers: { openai: { name: 'Mine' } } })]]
      .map(([t, c]) => usesProviderUsage(t, c)), [true, false, true, true, false, false, true],
    'the usage is the provider\'s, as Codex\'s page decides it, for a thread on a provider other than openai, or where config.toml names another or defines its own openai');
    const gatewayView = (read, config = { model_provider: 'gateway' }) => view({ account: null, requiresOpenaiAuth: false, limits: read.rateLimits, accountId: read.accountId,
      usageConfig: usageConfigOf(config), provider: { id: 'gateway', name: 'Acme gateway', region: '' } });
    const spent = gatewayView(gatewayRead('3.35', 33));
    eq([rowsOf(spent), barsOf(spent), spent.bars.map((b) => [b.level, b.tooltip])],
      [['Sign-in: Acme gateway', 'Monthly spend: $3.35 of $5.00 used'], ['Monthly spend 67% 1798000000000'], [['normal', undefined]]],
      'a gateway\'s spend is a Monthly spend row of what was spent of the limit and a bar of the share used with when it resets');
    eq([69, 70, 84, 85, 99].map((u) => gatewayView(gatewayRead('1', 100 - u)).bars.map((b) => `${b.level} ${b.tooltip || ''}`.trim())[0]),
      ['normal', 'high You\u2019re approaching the Acme gateway spending limit', 'high You\u2019re approaching the Acme gateway spending limit',
        'high You\u2019re approaching the Acme gateway spending limit', 'high You\u2019re approaching the Acme gateway spending limit'],
      'the bar is high from 70% used, with Codex\'s warning in its tooltip');
    const atCap = gatewayView(gatewayRead('5.00', 0, { spendControlReached: true }));
    eq(atCap.bars.map((b) => [b.percent, b.level, b.tooltip]), [[100, 'full', 'Acme gateway spending limit reached']], 'and full once the provider says the limit is reached');
    const noCap = gatewayView(gatewayRead('1.01', 100, { individualLimit: { unit: 'usd', limit: 'unlimited', used: '1.01', remainingPercent: 100, resetsAt: 1798000000 } }));
    eq([rowsOf(noCap), barsOf(noCap)], [['Sign-in: Acme gateway', 'Monthly spend: $1.01 used · No limit'], []], 'with no limit there is the row of what was spent and no bar');
    eq([rowsOf(gatewayView(gatewayRead('3.35', 33), {})), rowsOf(gatewayView(gatewayRead('3.35', 33), null))], [['Sign-in: Acme gateway'], ['Sign-in: Acme gateway']],
      'where config.toml\'s provider is openai, or was not read, the usage is the account\'s and there is no spend');
    const spendStatus = account.statusOf({ state: { read: true, account: { type: 'chatgpt' }, limits: main }, spend: providerSpendOf(gatewayRead('4.40', 12)) });
    eq([spendStatus.limits, spendStatus.alert, spendStatus.why, spendStatus.spend && spendStatus.spend.used, spendStatus.spend && spendStatus.spend.remainingPercent],
      [[], null, '', '$4.40', 12], '/status shows a provider\'s spend in place of the rate limits and their alert, as Codex\'s /status does');
    eq(account.statusOf({ state: { read: true, account: { type: 'chatgpt' }, limits: main } }).spend, null, 'and without one has none');
    const noSpend = account.statusOf({ state: { read: true, account: { type: 'chatgpt' }, limits: main }, providerUsage: true });
    eq([noSpend.limits, noSpend.alert, noSpend.spend, !!noSpend.why], [[], null, null, true],
      'a conversation whose usage is its provider\'s, with no spend read, has no rate limits in /status, as the channel\'s are another account\'s, and says why');
    const withConv = view({ account: { type: 'apiKey' } }, { channel: 'Work', conv: { title: 'Fix it', model: 'gpt-x', effort: 'high' },
      usage: { total: { inputTokens: 21526, outputTokens: 4, cachedInputTokens: 0, cacheWriteInputTokens: 21524, reasoningOutputTokens: 0, totalTokens: 21530 },
        last: { inputTokens: 21526 }, window: 828400 } });
    eq([rowsOf(withConv), withConv.conversation.title, rowsOf(withConv.conversation)],
      [['Channel: Work', 'Sign-in: API key'], 'Fix it', ['Tokens: 21.5K in · 4 out']],
      'with more than one channel the part names the one it read, and the conversation in front has the one row of its tokens');
    eq(rowsOf(view({ account: { type: 'apiKey' } }, { conv: { title: '', model: '', effort: '' }, usage: null }).conversation), [],
      'a conversation that has had no turn has no rows yet');
    eq([account.signInOf({ read: false }), account.signInOf({ read: true, account: null, requiresOpenaiAuth: true })].map((x) => [x.authMethod, x.requiresAuth]),
      [[null, true], [null, true]], 'before Codex answers, and signed out, there is no sign-in and Codex needs one');
    eq(['apiKey', 'amazonBedrock', 'gcp'].map((type) => account.signInOf({ read: true, account: { type }, requiresOpenaiAuth: type === 'apiKey' })).map((x) => [x.authMethod, x.openAIAuth, x.requiresAuth, x.email]),
      [['apikey', 'apikey', true, null], ['amazonBedrock', null, false, null], ['gcp', null, false, null]],
      'an API key, Amazon Bedrock and Google Cloud are told apart as Codex\'s page tells them');
    eq(account.signInOf({ read: true, account: { type: 'chatgpt', email: 'a@example.com', planType: 'plus', workspaceName: 'Research' }, requiresOpenaiAuth: true }, 'Work'),
      { channel: 'Work', authMethod: 'chatgpt', openAIAuth: 'chatgpt', requiresAuth: true, email: 'a@example.com', planType: 'plus', planName: 'Plus', workspace: 'Research', userId: null },
      'a ChatGPT sign-in has its email, plan and workspace');
    eq([account.signInOf({ read: true, account: { type: 'chatgpt', email: 'a@example.com', planType: 'pro' }, authMode: 'personalAccessToken', userId: 'user-9', requiresOpenaiAuth: true }).authMethod,
      account.signInOf({ read: true, account: { type: 'chatgpt', email: 'a@example.com', planType: 'pro' }, authMode: 'personalAccessToken', userId: 'user-9', requiresOpenaiAuth: true }).userId],
    ['personalAccessToken', 'user-9'], 'a personal access token, which account/updated names, is told apart from a ChatGPT sign-in, with its user');
  }

  /* ── one channel: reading, caching, notifications ── */
  {
    let clock = T0;
    const log = path.join(tmp('codex-account-log'), 'log.jsonl');
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(chatgpt) } }], env: process.env, now: () => clock });
    /* The part once the reading in flight is in: at once when it already is, else at the change it makes, which the
       check after it then looks at. Nothing else runs between accountInfo() and taking the next change, so the change
       cannot be missed. */
    const settledTo = async (id, done) => {
      const v = engine.accountInfo(id);
      if (done(v)) return v;
      await next(engine);
      return engine.accountInfo(id);
    };
    try {
      let changed = next(engine);
      const first = engine.accountInfo('');
      eq([rowsOf(first), barsOf(first), first.links, typeof first.then], [['Sign-in: Not known yet'], [], [], 'undefined'],
        'accountInfo() answers at once, before Codex has: the sign-in is not known yet');
      eq(await changed, 'changed', 'and tells its listeners once the reading is in');
      const read = engine.accountInfo('');
      eq([rowsOf(read), barsOf(read)],
        [['Email: someone@example.com', 'Plan: Pro', 'Tokens today: 123,456', 'Tokens in all: 52,340,000'], ['5h limit 42% 1797200000000', 'Weekly limit 7% 1797700000000']],
        'then it has the sign-in, the windows and the tokens of the account');
      clock = T0 + 1000;
      engine.accountInfo('');
      eq(['account/read', 'account/rateLimits/read', 'account/usage/read'].map((m) => reads(log, m)), [1, 1, 1], 'asked again soon after, it does not read again');

      /* Codex's notifications come from the conversation's app-server, the only one running. */
      const c = await engine.createSession('/w');
      const notify = (method, params) => c._server.request('fake/notify', { method, params });
      let calls = 0;
      const d = engine.onDidChangeAccountInfo(() => { calls++; });
      d.dispose();
      changed = next(engine);
      await notify('account/rateLimits/updated', { rateLimits: { limitId: 'codex', limitName: null, planType: null, rateLimitReachedType: null, credits: null,
        primary: { usedPercent: 50, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: 1797700000 } } });
      eq([await changed, barsOf(engine.accountInfo('')), rowsOf(engine.accountInfo('')).slice(0, 2), calls],
        ['changed', ['5h limit 50% 1797200000000', 'Weekly limit 7% 1797700000000'], ['Email: someone@example.com', 'Plan: Pro'], 0],
        'a rate-limit update is merged into the reading at once, its nulls leaving what the reading had, and a listener that was disposed is not called');
      await notify('account/rateLimits/updated', { rateLimits: { limitId: 'codex_spark', limitName: 'Spark', primary: { usedPercent: 9, windowDurationMins: 300, resetsAt: 1797201000 }, secondary: null } });
      eq([barsOf(engine.accountInfo('')), (await engine.statusInfo('', { model: 'Spark' })).limits.map((l) => `${l.limitId} ${l.usedPercent}`)],
        [['5h limit 50% 1797200000000', 'Weekly limit 7% 1797700000000'], ['codex 50', 'codex 7', 'codex_spark 9']],
        'an update of another limit goes to that limit\'s windows, which have no bar');
      eq(reads(log, 'account/rateLimits/read'), 1, 'neither reads the limits again');

      /* An update that leaves out a window the reading had: the window may be gone, so the limits are read again at
         once, however soon after the last reading. */
      await c._server.request('fake/account', { rateLimits: { rateLimits: { ...main, primary: { usedPercent: 51, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: null },
        rateLimitsByLimitId: { codex_spark: spark }, ordinaryUsageAllowed: true } });
      await notify('account/rateLimits/updated', { rateLimits: { limitId: 'codex', primary: { usedPercent: 51, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: null } });
      const gone = await settledTo('', (v) => barsOf(v).length === 1);
      eq([reads(log, 'account/rateLimits/read'), barsOf(gone), clock], [2, ['5h limit 51% 1797200000000'], T0 + 1000],
        'a window left out soon after a reading has the limits read again at once, and the window that is gone has no bar');

      /* Without anything to read again, a reading lasts a minute. */
      const at = clock;
      await c._server.request('fake/account', { usage: { ...chatgpt.usage, dailyUsageBuckets: [{ startDate: '2026-12-13', tokens: 200000 }] } });
      clock = at + account.RELOAD_MS - 1;
      engine.accountInfo('');
      eq(reads(log, 'account/usage/read'), 2, 'within a minute of a reading, nothing is read again');
      clock = at + account.RELOAD_MS;
      const later = await settledTo('', (v) => rowsOf(v).includes('Tokens today: 200,000'));
      eq([reads(log, 'account/usage/read'), rowsOf(later)[2]], [3, 'Tokens today: 200,000'], 'a minute after it, accountInfo() reads the account again');

      /* Signing out in this app-server: the account is gone at once, and read again. */
      clock += account.DIRTY_MS;
      await c._server.request('fake/account', { account: { account: null, requiresOpenaiAuth: true }, rateLimits: { error: 'codex account authentication required to read rate limits' },
        usage: { error: 'codex account authentication required to read token usage' } });
      changed = next(engine);
      await notify('account/updated', { authMode: null, planType: null });
      eq(await changed, 'changed', 'account/updated tells the listeners');
      const out = engine.accountInfo('');
      eq([rowsOf(out)[0], linksOf(out), barsOf(out), (await engine.authState('')).authMethod], ['Sign-in: Not signed in', ['Sign in -> agentTower.chat.signIn'], [], null],
        'account/updated without a sign-in shows it signed out at once, with Sign in and none of the account\'s limits, and authState() says so');
      /* statusInfo() waits for the reading the notification started. */
      await engine.statusInfo('');
      const after = engine.accountInfo('');
      eq([reads(log, 'account/read'), rowsOf(after), barsOf(after)], [4, ['Sign-in: Not signed in'], []],
        'and reads the account again, which has no limits and no tokens now');

      /* The conversation in front: its model and effort, then the tokens of its turn. */
      const before = engine.accountInfo(c.id);
      eq([before.conversation.title, rowsOf(before.conversation)], ['Fix the parser', []],
        'the conversation in front has its title, and no rows before its first turn');
      await c.send('hello');
      eq(rowsOf(engine.accountInfo(c.id).conversation), ['Tokens: 120 in · 30 out'],
        'after it, its tokens come from Codex\'s token usage of the conversation');
      eq(engine.accountInfo('').conversation, undefined, 'with no conversation of Codex in front there is no conversation part');
      c.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── Amazon Bedrock: no Codex account for limits or tokens ── */
  {
    let clock = T0;
    const log = path.join(tmp('codex-account-bedrock'), 'log.jsonl');
    const state = { account: { account: { type: 'amazonBedrock', usesCodexManagedCredentials: false }, requiresOpenaiAuth: false, userId: null } };
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(state) } }], env: process.env, now: () => clock });
    try {
      const changed = next(engine);
      engine.accountInfo('');
      await changed;
      const v = engine.accountInfo('');
      eq([rowsOf(v), barsOf(v), linksOf(v)], [['Sign-in: Amazon Bedrock'], [], []],
        'an Amazon Bedrock sign-in has its Sign-in line and nothing more, as Codex reads no limits or tokens for it');
      const signIn = await engine.authState('');
      eq([signIn.authMethod, signIn.openAIAuth, signIn.requiresAuth, signIn.channel], ['amazonBedrock', null, false, 'Test'],
        'authState() gives the page the Amazon Bedrock sign-in, which needs no OpenAI sign-in');
      const c = await engine.createSession('/w');
      /* What Codex sends after each turn on Amazon Bedrock. */
      await c._server.request('fake/notify', { method: 'account/rateLimits/updated', params: { rateLimits: { limitId: 'codex', limitName: null, normalModelSlug: null,
        primary: null, secondary: null, credits: null, individualLimit: null, spendControlReached: null, planType: null, rateLimitReachedType: null } } });
      clock += account.DIRTY_MS;
      const w = engine.accountInfo('');
      eq([rowsOf(w), barsOf(w), reads(log, 'account/rateLimits/read')], [['Sign-in: Amazon Bedrock'], [], 1],
        'the empty rate-limit update Codex sends after a turn adds no bar and does not read the limits again');
      c.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── two channels, each its own account ── */
  {
    let clock = T0;
    const logs = { One: path.join(tmp('codex-account-one'), 'log.jsonl'), Two: path.join(tmp('codex-account-two'), 'log.jsonl') };
    const states = { One: { account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true } }, Two: chatgpt };
    const engine = createEngine({ channels: () => ['One', 'Two'].map((name) => ({ name, program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: logs[name], FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(states[name]) } })), env: process.env, now: () => clock });
    try {
      let changed = next(engine);
      engine.accountInfo('');
      await changed;
      eq(rowsOf(engine.accountInfo('')), ['Channel: One', 'Sign-in: API key'], 'with no conversation in front, the part is the default channel\'s, and names it');
      const c1 = await engine.createSession('/w', { channel: 'One' });
      const c2 = await engine.createSession('/w', { channel: 'Two' });
      changed = next(engine);
      engine.accountInfo(c2.id);
      await changed;
      const two = engine.accountInfo(c2.id);
      eq([rowsOf(two), barsOf(two).length, reads(logs.One, 'account/read'), reads(logs.Two, 'account/read')],
        [['Channel: Two', 'Email: someone@example.com', 'Plan: Pro', 'Tokens today: 123,456', 'Tokens in all: 52,340,000'], 2, 1, 1],
        'with a conversation of another channel in front, the part is that channel\'s account, read from its own app-server');
      /* Both app-servers run: a notification is merged into the reading of the channel whose app-server sent it. */
      await c1._server.request('fake/account', { account: { account: { type: 'amazonBedrock' }, requiresOpenaiAuth: false } });
      await c2._server.request('fake/account', { rateLimits: { ...chatgpt.rateLimits, rateLimits: { ...main, primary: { usedPercent: 60, windowDurationMins: 300, resetsAt: 1797200000 } } } });
      clock += account.DIRTY_MS;
      changed = next(engine);
      await c2._server.request('fake/notify', { method: 'account/rateLimits/updated', params: { rateLimits: { limitId: 'codex', primary: { usedPercent: 99, windowDurationMins: 300, resetsAt: 1797200000 } } } });
      eq(await changed, 'changed', 'a rate-limit update with two app-servers running changes the part');
      eq(barsOf(engine.accountInfo(c2.id))[0], '5h limit 99% 1797200000000',
        'and is merged into the reading of the channel that sent it, without reading it again');
      eq(rowsOf(engine.accountInfo('')), ['Channel: One', 'Sign-in: API key'], 'while the other channel keeps its own reading');
      c1.dispose(); c2.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── a gateway that reports its own spend: the channel's reading and a conversation's own ── */
  {
    let clock = T0;
    const log = path.join(tmp('codex-account-spend'), 'log.jsonl');
    const gateway = (used, left, reached = false) => ({ accountId: null, rateLimits: { limitId: 'gateway', limitName: 'Acme gateway', normalModelSlug: null, primary: null,
      secondary: null, credits: null, individualLimit: { unit: 'usd', limit: '5.00', used, remainingPercent: left, resetsAt: 1798000000 }, spendControlReached: reached,
      planType: null, rateLimitReachedType: null }, rateLimitsByLimitId: null, ordinaryUsageAllowed: null, rateLimitResetCredits: null, rateLimitUpsell: null });
    const state = { account: { account: null, requiresOpenaiAuth: false }, rateLimits: gateway('3.35', 33), threadRateLimits: gateway('3.60', 28),
      usage: { error: 'codex account authentication required to read token usage' } };
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: [extra, path.join(root, 'test', 'fake-codex', 'status.js')].join(path.delimiter), FAKE_CODEX_LOG: log, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(state),
        FAKE_CODEX_PROVIDER: 'gateway', FAKE_CODEX_PROVIDER_NAME: 'Acme gateway', FAKE_CODEX_THREAD_PROVIDER: 'gateway' } }], env: process.env, now: () => clock });
    const threadReads = () => readJsonLines(log).filter((r) => r.method === 'account/rateLimits/read' && r.params && r.params.threadId);
    try {
      const changed = next(engine);
      engine.accountInfo('');
      await changed;
      const v = engine.accountInfo('');
      eq([rowsOf(v), barsOf(v), v.bars.map((b) => b.level)], [['Sign-in: Acme gateway', 'Monthly spend: $3.35 of $5.00 used'], ['Monthly spend 67% 1798000000000'], ['normal']],
        'Account & usage has the gateway\'s spend of the channel\'s reading: what was spent of the limit, and a bar of the share used');
      const home = await engine.statusInfo('');
      eq([home.limits, home.spend && home.spend.used, home.spend && home.spend.name, threadReads().length], [[], '$3.35', 'Acme gateway', 0],
        '/status with no conversation has the channel\'s spend in place of the rate limits, and reads no thread');
      const c = await engine.createSession('/w');
      const own = await engine.statusInfo(c.id);
      eq([own.spend && own.spend.used, own.spend && own.spend.remainingPercent, own.limits, threadReads().map((r) => [r.params.threadId === c.id, r.params.excludeResetCreditDetails])],
        ['$3.60', 28, [], [[true, true]]], '/status in a conversation on a provider other than openai reads that thread\'s spend, as Codex\'s page reads it');
      const said = typeof engine.providerSpend === 'function' ? await engine.providerSpend(c.id) : {};
      eq([said.channel, said.spend && said.spend.usedPercent, threadReads().length], ['Test', 72, 1], 'providerSpend() gives the banner the same, without reading again within a few seconds');
      await c._server.request('fake/account', { threadRateLimits: gateway('5.00', 0, true) });
      clock += account.DIRTY_MS;
      const reached = typeof engine.providerSpend === 'function' ? await engine.providerSpend(c.id) : {};
      eq([reached.spend && reached.spend.reached, reached.spend && reached.spend.usedPercent, threadReads().length], [true, 100, 2],
        'once the reading is old it is read again, which says the limit is reached');
      await c._server.request('fake/account', { threadRateLimits: { error: 'usage is unavailable for model provider `test`' } });
      const fresh = typeof engine.providerSpend === 'function' ? await engine.providerSpend({ sessionId: c.id, fresh: true }) : {};
      eq([fresh.spend, threadReads().length], [null, 3], 'read anew when asked, and a thread whose provider reports no usage has no spend');
      c.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── a conversation on a provider that reports no spend: /status says the rate limit is unavailable, as Codex's
     /status does, and shows none of the ChatGPT account's limits ── */
  {
    const page = require(path.join(root, 'chat', 'media', 'codex-composer.js'));
    const host = require(path.join(root, 'chat', 'src', 'host', 'codex-composer.js'));
    const log = path.join(tmp('codex-account-no-spend'), 'log.jsonl');
    const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_THREAD_PROVIDER: 'gateway',
        FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ ...chatgpt, threadRateLimits: { error: 'usage is unavailable for model provider `gateway`' } }) } }],
    env: process.env, now: () => T0 });
    try {
      const changed = next(engine);
      engine.accountInfo('');
      await changed;
      const c = await engine.createSession('/w');
      const st = await engine.statusInfo(c.id);
      const rows = page.statusRows(host.statusForPage(st), T0).filter((r) => r.label && r.label !== 'Session/Chat:' && r.label !== 'Context:').map((r) => `${r.label} ${r.value}`);
      eq([c._modelProvider, st.limits.map((l) => l.label), st.alert, st.spend, rows], ['gateway', [], null, null, ['Rate limit: Unavailable']],
        'in a conversation on a provider other than openai that reports no spend, /status has Codex\'s Rate limit: Unavailable and none of the ChatGPT account\'s windows');
      const home = await engine.statusInfo('');
      eq(home.limits.map((l) => l.label), ['5 hour limit', 'Weekly limit'], 'while /status with no conversation still has the account\'s windows');
      c.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── what the spend banner reads as a turn ends (chat/src/host/codex-spend.js on the engine): nothing for a
     conversation whose usage is the ChatGPT account's, and for a provider's only the thread's own spend, the channel's
     reading left to its own pace ── */
  {
    let spendPart = null;
    try { spendPart = require(path.join(root, 'chat', 'src', 'host', 'codex-spend.js')); } catch (_) { spendPart = null; }
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await pause(20); return fn(); };
    const threadReadsIn = (log) => readJsonLines(log).filter((r) => r.method === 'account/rateLimits/read' && r.params && r.params.threadId).length;
    const bannerOn = (c, engine) => (spendPart ? spendPart.createCodexSpend({ conversation: c, engine: () => engine, post: () => {} }) : null);

    const logA = path.join(tmp('codex-account-turns-chatgpt'), 'log.jsonl');
    const chatgptEngine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: logA, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify(chatgpt) } }], env: process.env, now: () => T0 });
    let partA = null;
    try {
      const changed = next(chatgptEngine);
      chatgptEngine.accountInfo('');
      await changed;
      const c = await chatgptEngine.createSession('/w');
      /* Codex names the thread's model provider openai, as for a ChatGPT sign-in. */
      await c._server.request('fake/notify', { method: 'thread/settings/updated', params: { threadId: c.id, threadSettings: { modelProvider: 'openai' } } });
      await until(() => c._modelProvider === 'openai');
      partA = bannerOn(c, chatgptEngine);
      if (partA) partA.ready();
      await pause(200);
      const before = [reads(logA, 'account/read'), reads(logA, 'account/rateLimits/read')];
      await c.send('hello');
      await pause(400);
      eq([!!partA, c._modelProvider, reads(logA, 'account/read') - before[0], reads(logA, 'account/rateLimits/read') - before[1], threadReadsIn(logA)], [true, 'openai', 0, 0, 0],
        'as a turn of a conversation on the ChatGPT account ends, the spend banner reads nothing: neither the account nor its limits, nor a thread\'s');
      c.dispose();
    } finally { if (partA) partA.dispose(); await chatgptEngine.dispose(); }

    const logB = path.join(tmp('codex-account-turns-gateway'), 'log.jsonl');
    const gateway = (used, left) => ({ accountId: null, rateLimits: { limitId: 'gateway', limitName: 'Acme gateway', normalModelSlug: null, primary: null, secondary: null,
      credits: null, individualLimit: { unit: 'usd', limit: '5.00', used, remainingPercent: left, resetsAt: 1798000000 }, spendControlReached: false, planType: null,
      rateLimitReachedType: null }, rateLimitsByLimitId: null, ordinaryUsageAllowed: null, rateLimitResetCredits: null, rateLimitUpsell: null });
    const gatewayEngine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_EXTRA: [extra, path.join(root, 'test', 'fake-codex', 'status.js')].join(path.delimiter), FAKE_CODEX_LOG: logB,
        FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ account: { account: null, requiresOpenaiAuth: false }, rateLimits: gateway('3.35', 33), threadRateLimits: gateway('3.60', 28),
          usage: { error: 'codex account authentication required to read token usage' } }), FAKE_CODEX_PROVIDER: 'gateway', FAKE_CODEX_PROVIDER_NAME: 'Acme gateway', FAKE_CODEX_THREAD_PROVIDER: 'gateway' } }],
    env: process.env, now: () => T0 });
    let partB = null;
    try {
      const changed = next(gatewayEngine);
      gatewayEngine.accountInfo('');
      await changed;
      const c = await gatewayEngine.createSession('/w');
      partB = bannerOn(c, gatewayEngine);
      if (partB) partB.ready();
      await until(() => threadReadsIn(logB) >= 1);
      const before = [reads(logB, 'account/read'), threadReadsIn(logB)];
      await c.send('one');
      await until(() => threadReadsIn(logB) >= before[1] + 1);
      await c.send('two');
      await until(() => threadReadsIn(logB) >= before[1] + 2);
      await pause(300);
      eq([!!partB, reads(logB, 'account/read'), reads(logB, 'account/read') - before[0], threadReadsIn(logB) - before[1]], [true, 1, 0, 2],
        'two turns of a provider\'s conversation ending within a few seconds read the thread\'s own spend twice and the channel once, as it was read at first');
      c.dispose();
    } finally { if (partB) partB.dispose(); await gatewayEngine.dispose(); }
  }

  /* ── Codex cannot be started ── */
  {
    const engine = createEngine({ channels: () => [{ name: 'Test', program: path.join(tmp('codex-account-none'), 'no-such-codex'), args: [], env: {} }], env: process.env, now: () => T0 });
    try {
      const changed = next(engine);
      engine.accountInfo('');
      eq([await changed, rowsOf(engine.accountInfo(''))], ['changed', ['Sign-in: Not known yet']], 'when Codex cannot be started, the sign-in stays not known');
    } finally { await engine.dispose(); }
  }
};
