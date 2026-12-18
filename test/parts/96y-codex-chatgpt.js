// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What only a ChatGPT sign-in has in Codex, replayed against the stand-in app-server with test/fake-codex/chatgpt.js
 * answering in the shapes of Codex 0.177's protocol: Usage & billing (the limits, credits, reset credits and token use,
 * and using a reset), the plan and its link, what signing out leaves, the speed tiers and /fast, the persistent effort,
 * a retiring model's replacement, and a connector Codex suggests. None of it has run against a real ChatGPT sign-in.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'chatgpt.js');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const rowsOf = (v) => ((v && v.rows) || []).map((r) => `${r.label}: ${r.value}`);
  const barsOf = (v) => ((v && v.bars) || []).map((b) => `${b.label} ${b.percent}%`);
  const requestsOf = (log) => readJsonLines(log);
  const sent = (log, method) => requestsOf(log).filter((r) => r.method === method).map((r) => r.params);
  /* The next onDidChangeAccountInfo, or 'no change' after 15 seconds, which fails the check that waits for it. */
  const next = (engine) => new Promise((resolve) => {
    let d = null;
    const timer = setTimeout(() => { if (d) d.dispose(); resolve('no change'); }, 15000);
    d = engine.onDidChangeAccountInfo(() => { clearTimeout(timer); d.dispose(); resolve('changed'); });
  });
  /* The next event of conversation `conv` that `pick` takes, or null after 15 seconds. */
  const nextEvent = (conv, pick) => new Promise((resolve) => {
    let off = null;
    const timer = setTimeout(() => { if (off) off(); resolve(null); }, 15000);
    off = conv.on((ev) => { if (pick(ev)) { clearTimeout(timer); off(); resolve(ev); } });
  });

  const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
  const RETIRES = Math.floor((T0 + 30 * 864e5) / 1000);
  const main = { limitId: 'codex', limitName: null, planType: 'pro', rateLimitReachedType: null, spendControlReached: null, individualLimit: null,
    credits: { hasCredits: true, unlimited: false, balance: '125.50' },
    primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: 1797200000 }, secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: 1797700000 } };
  const resets = { availableCount: 2, credits: [
    { id: 'rc-1', resetType: 'codexRateLimits', status: 'available', grantedAt: 1797000000, expiresAt: 1798000000, title: 'Weekly reset', description: 'Restores your 5-hour and weekly limits' },
    { id: 'rc-2', resetType: 'codexRateLimits', status: 'available', grantedAt: 1797100000, expiresAt: null, title: null, description: null },
  ] };
  const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
  const models = [
    { id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', description: '', hidden: false, isDefault: true, inputModalities: ['text', 'image'],
      defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high'),
      serviceTiers: [{ id: 'fast', name: 'Quick', description: 'Some words of the model list' }, { id: 'ultrafast', name: 'Ultra', description: '' }, { id: 'flex', name: 'Flex', description: 'Slower, cheaper' }],
      defaultServiceTier: 'fast', upgrade: 'gpt-next',
      upgradeInfo: { model: 'gpt-next', upgradeCopy: 'Try GPT Next', modelLink: 'https://example.com/models/gpt-next', migrationMarkdown: null, retirementAt: RETIRES } },
    { id: 'gpt-next', model: 'gpt-next', displayName: 'GPT Next', description: '', hidden: false, isDefault: false, inputModalities: ['text'],
      defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high', 'persistent'), serviceTiers: [], defaultServiceTier: null, upgrade: null, upgradeInfo: null },
    { id: 'gpt-mini', model: 'gpt-mini', displayName: 'GPT Mini', description: '', hidden: false, isDefault: false, inputModalities: ['text'],
      defaultReasoningEffort: 'low', supportedReasoningEfforts: efforts('low', 'medium'), serviceTiers: [], defaultServiceTier: null, upgrade: null, upgradeInfo: null },
    { id: 'gpt-locked', model: 'gpt-locked', displayName: 'GPT Locked', description: '', hidden: false, isDefault: false, inputModalities: ['text'], disabledReason: 'Upgrade your plan to use it',
      defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('medium', 'persistent'), serviceTiers: [], defaultServiceTier: null, upgrade: null, upgradeInfo: null },
  ];
  const UPSELL = { banner_type: 'usage_limit', title: 'You are close to your limit', body: 'Add credits to keep going', actions: [{ action: 'add_credits', label: 'Add credits' }] };
  const chatgpt = {
    account: { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'pro', workspaceName: null }, requiresOpenaiAuth: true, userId: 'user-1' },
    rateLimits: { accountId: 'acct-1', rateLimits: main, rateLimitsByLimitId: { codex: main }, ordinaryUsageAllowed: true, rateLimitResetCredits: resets, rateLimitUpsell: UPSELL },
    usage: { summary: { lifetimeTokens: 52340000, peakDailyTokens: 900000, currentStreakDays: 3, longestStreakDays: 9, longestRunningTurnSec: 1200 },
      dailyUsageBuckets: [{ startDate: '2026-12-12', tokens: 900 }, { startDate: '2026-12-13', tokens: 123456 }] },
    models,
    config: { model: 'gpt-test' },
  };
  const engineOf = (state, log, clock) => createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_CHATGPT_STATE: JSON.stringify(state) } }], env: process.env, now: () => clock.at });

  /* ── a ChatGPT sign-in ── */
  {
    const clock = { at: T0 };
    const log = path.join(tmp('codex-chatgpt-log'), 'log.jsonl');
    const engine = engineOf(chatgpt, log, clock);
    try {
      await section('the account part', async () => {
        const changed = next(engine);
        engine.accountInfo('');
        eq(await changed, 'changed', 'the account part is read');
        const v = engine.accountInfo('');
        eq(rowsOf(v), ['Email: someone@example.com', 'Plan: Pro', 'Tokens today: 123,456', 'Tokens in all: 52,340,000'],
          'the account part has the email, the plan and the tokens, and no credit balance, usage resets, limit or spend cap rows, as in Codex\'s list block');
        eq(sent(log, 'account/rateLimits/read').map((p) => p && p.excludeResetCreditDetails), [true], 'the background read leaves the reset credits\' details out');
        eq([await engine.authState(''), await engine.rateLimitUpsell(''), (await engine.statusInfo('')).rateLimitUpsell], [
          { channel: 'Test', authMethod: 'chatgpt', openAIAuth: 'chatgpt', requiresAuth: true, email: 'someone@example.com', planType: 'pro', planName: 'Pro', workspace: null, userId: null },
          { channel: 'Test', upsell: UPSELL }, UPSELL],
        'the page has the ChatGPT sign-in with its email and plan, and the usage banner the backend gave with the limits, as Codex gives it');
      });

      await section('Usage & billing', async () => {
        const u = await engine.usageAndBilling('');
        eq([u.channel, u.signIn], ['Test', { kind: 'chatgpt', email: 'someone@example.com', plan: 'pro', planName: 'Pro', workspace: null, required: true }],
          'Usage & billing names the sign-in, its email and its plan');
        eq(u.limits.map((l) => [l.label, l.usedPercent, l.remainingPercent, l.resetsAt]),
          [['5 hour limit', 42, 58, 1797200000000], ['Weekly limit', 7, 93, 1797700000000]], 'each window of the limit with its share used and left and when it resets');
        eq([u.reached, u.usageAllowed, u.credits, u.spendCap], ['', true, { hasCredits: true, unlimited: false, balance: '125.50' }, null],
          'whether the limit is reached and included usage allowed, the credit balance, and no spend cap');
        eq(u.resets, { available: 2, credits: [
          { id: 'rc-1', title: 'Weekly reset', description: 'Restores your 5-hour and weekly limits', resetType: 'codexRateLimits', status: 'available', grantedAt: 1797000000000, expiresAt: 1798000000000 },
          { id: 'rc-2', title: null, description: null, resetType: 'codexRateLimits', status: 'available', grantedAt: 1797100000000, expiresAt: null }] },
        'the usage resets available, each with its title, when it was granted and when it expires');
        eq(u.tokens, { today: 123456, lifetime: 52340000, peakDaily: 900000, currentStreakDays: 3, longestStreakDays: 9,
          daily: [{ date: '2026-12-12', tokens: 900 }, { date: '2026-12-13', tokens: 123456 }] }, 'the tokens Codex counted for the account');
        eq([u.links, u.rateLimitUpsell], [[{ id: 'plans', label: 'View plans', url: 'https://chatgpt.com/pricing/' }], UPSELL], 'a personal plan links to the plans, and the usage banner goes with it');
        eq([sent(log, 'account/rateLimits/read').slice(-1)[0], u.why], [{}, ''], 'Usage & billing reads the limits with the reset credits\' details');
      });

      await section('using a usage reset', async () => {
        const first = await engine.useLimitReset({});
        const asked = sent(log, 'account/rateLimitResetCredit/consume');
        eq([first, asked.length, typeof asked[0].idempotencyKey, asked[0].idempotencyKey.length > 8, 'creditId' in asked[0]], [{ outcome: 'reset' }, 1, 'string', true, false],
          'using a reset asks Codex with a key of its own for this attempt and no credit named, so that Codex picks the next one');
        const u = await engine.usageAndBilling('');
        eq([u.resets.available, u.limits.map((l) => l.usedPercent)], [1, [0, 0]], 'afterwards one reset is left and the windows are reset');
        eq(await engine.useLimitReset({ idempotencyKey: asked[0].idempotencyKey }), { outcome: 'alreadyRedeemed' }, 'the same attempt again is answered as already redeemed');
        eq([await engine.useLimitReset({ creditId: 'rc-2' }), sent(log, 'account/rateLimitResetCredit/consume').slice(-1)[0].creditId], [{ outcome: 'reset' }, 'rc-2'],
          'a reset named is the one used');
        eq(await engine.useLimitReset({}), { outcome: 'noCredit' }, 'with none left Codex says so');
      });

      const c = await engine.createSession('/w');
      await section('the speed tiers', async () => {
        eq(await engine.serviceTiers({ sessionId: c.id }), { available: true, model: 'gpt-test',
          tiers: [{ id: 'fast', name: 'Fast', description: '1.5x speed, increased usage', kind: 'fast' },
            { id: 'ultrafast', name: 'Ultrafast', description: 'The fastest available responses for latency-sensitive work', kind: 'ultrafast' },
            { id: 'flex', name: 'Flex', description: 'Slower, cheaper', kind: null }],
          selected: 'fast', saved: null, defaultTier: 'fast', profile: null },
        'the speeds are the conversation\'s model\'s, the fast and ultrafast ones named in the words of Codex\'s page, and without one saved in config.toml the model\'s default is the one in use');
        const ids = async () => (await engine.serviceTiers({ sessionId: c.id })).tiers.map((t) => t.id);
        await c._server.request('fake/chatgpt', { requirements: { requirements: { featureRequirements: { fast_mode: false } }, supportsIndependentSpeedModes: null } });
        const shared = await ids();
        await c._server.request('fake/chatgpt', { requirements: { requirements: { featureRequirements: { fast_mode: false } }, supportsIndependentSpeedModes: true } });
        const apart = await ids();
        await c._server.request('fake/chatgpt', { requirements: { requirements: { featureRequirements: { ultrafast_mode: false } }, supportsIndependentSpeedModes: true } });
        const noUltra = await ids();
        await c._server.request('fake/chatgpt', { requirements: { requirements: null } });
        eq([shared, apart, noUltra, await ids()], [['flex'], ['ultrafast', 'flex'], ['fast', 'flex'], ['fast', 'ultrafast', 'flex']],
          'a speed the account\'s requirements turn off is not offered: fast mode turns both off where Codex does not judge the two apart');
        eq(sent(log, 'model/list').slice(-1)[0], { includeHidden: true, cursor: null, limit: 100 }, 'the models are read with the hidden ones, as Codex\'s page reads them for the speed');
        const seen = [];
        const d = engine.onDidChangeCodexSettings((ev) => { if (ev.what === 'serviceTier') seen.push(ev); });
        /* Another conversation open beside it, its speed read as its page reads it. */
        const other = await engine.createSession('/w');
        eq((await engine.serviceTiers({ sessionId: other.id })).selected, 'fast', 'another open conversation runs at the model\'s default speed');
        const updates = sent(log, 'thread/settings/update').length;
        const r = await engine.setServiceTier({ sessionId: c.id, tier: 'ultrafast' });
        eq([sent(log, 'config/batchWrite').slice(-1)[0], sent(log, 'thread/settings/update').slice(updates), r.tier, r.threads],
          [{ edits: [{ keyPath: 'service_tier', value: 'ultrafast', mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true },
            [{ threadId: c.id, serviceTier: 'ultrafast' }], 'ultrafast', [c.id]],
          'a speed is given to the conversation it was picked in for its next turns, and written to config.toml as Codex\'s page writes it, for new conversations; no other conversation is changed');
        eq([(await engine.serviceTiers({ sessionId: c.id })).selected, (await engine.serviceTiers({ sessionId: other.id })).selected], ['ultrafast', 'fast'],
          'it is the one in use there, and the other open conversation keeps its own, as Codex keeps a loaded conversation\'s speed');
        const writes = sent(log, 'config/batchWrite').length;
        await engine.setServiceTier({ sessionId: other.id, tier: 'ultrafast' });
        eq([sent(log, 'config/batchWrite').length - writes, sent(log, 'thread/settings/update').slice(-1)[0], (await engine.serviceTiers({ sessionId: other.id })).selected],
          [0, { threadId: other.id, serviceTier: 'ultrafast' }, 'ultrafast'], 'the speed config.toml already holds is not written again; the conversation still takes it');
        other.dispose();
        await engine.setServiceTier({ sessionId: c.id, tier: null });
        const std = await engine.serviceTiers({ sessionId: c.id });
        eq([sent(log, 'config/batchWrite').slice(-1)[0].edits, sent(log, 'thread/settings/update').slice(-1)[0], std.selected, std.saved],
          [[{ keyPath: 'service_tier', value: 'default', mergeStrategy: 'upsert' }], { threadId: c.id, serviceTier: 'default' }, null, 'default'],
          'standard speed is written as "default", and then no tier is in use');
        eq(seen.map((ev) => [ev.what, ev.channel, ev.tier, ev.threadId === c.id]), [['serviceTier', 'Test', 'ultrafast', true], ['serviceTier', 'Test', 'ultrafast', false], ['serviceTier', 'Test', null, true]],
          'each change is told to the settings listeners, with the conversation it was made in');
        d.dispose();
        await c._server.request('fake/chatgpt', { config: { model: 'gpt-test', profile: 'work', profiles: { work: { service_tier: 'fast' } } } });
        const prof = await engine.serviceTiers({ sessionId: c.id });
        await engine.setServiceTier({ sessionId: c.id, tier: 'ultrafast' });
        eq([prof.saved, prof.profile, sent(log, 'config/batchWrite').slice(-1)[0].edits[0].keyPath], ['fast', 'work', 'profiles.work.service_tier'],
          'with a profile in use the speed is the profile\'s, read and written there');
        await c._server.request('fake/chatgpt', { config: { model: 'gpt-test' } });
      });

      await section('a retiring model', async () => {
        eq(await engine.modelUpgrade({ sessionId: c.id }), { model: 'gpt-test', modelName: 'GPT Test',
          replacement: { id: 'gpt-next', model: 'gpt-next', displayName: 'GPT Next', defaultReasoningEffort: 'medium', efforts: ['low', 'medium', 'high', 'persistent'] },
          retirementAt: RETIRES * 1000, hasRetired: false, upgradeCopy: 'Try GPT Next', modelLink: 'https://example.com/models/gpt-next', migrationMarkdown: null },
        'a model Codex\'s catalog upgrades names its replacement, which the account can use, and when the model retires');
        clock.at = RETIRES * 1000;
        eq((await engine.modelUpgrade({ sessionId: c.id })).hasRetired, true, 'from its retirement on it has retired');
        clock.at = T0;
        eq([await engine.modelUpgrade({ model: 'gpt-next' }), await engine.modelUpgrade({ model: 'gpt-mini' })], [null, null], 'a model with no upgrade has none');
        await c._server.request('fake/chatgpt', { models: models.filter((m) => m.id !== 'gpt-next') });
        eq(await engine.modelUpgrade({ sessionId: c.id }), null, 'nor one whose replacement the account cannot use');
        await c._server.request('fake/chatgpt', { models });
      });

      await section('the persistent effort', async () => {
        eq(await engine.persistentModels({ sessionId: c.id }), { models: [] },
          'a ChatGPT sign-in has no /persistent: the efforts Codex\'s page shows for it are the backend\'s, which the app-server does not give, and its default set has no persistent');
        const was = c.getModel();
        const got = await c.usePersistent();
        const effort = (c.options().find((o) => o.id === 'effort') || {}).value;
        eq([was, got, c.getModel(), effort], ['codex/gpt-test', 'gpt-next', 'codex/gpt-next', 'persistent'],
          '/persistent moves the conversation to a model that takes the persistent effort and puts it on that effort');
        await c.send('hello');
        const t = sent(log, 'turn/start').slice(-1)[0];
        eq([t.model, t.effort], ['gpt-next', 'persistent'], 'and the next turn runs that way');
        let err = '';
        try { await (await engine.createSession('/w')).usePersistent('gpt-mini'); } catch (e) { err = e.message; }
        eq(err, 'gpt-mini does not take the persistent effort', 'a model that does not take it is refused');
      });

      await section('a connector Codex suggests', async () => {
        const meta = { codex_approval_kind: 'tool_suggestion', suggest_type: 'install', suggest_reason: 'To read the design doc', tool_id: 'connector_gdrive',
          tool_name: 'Google Drive', tool_type: 'connector', install_url: 'https://chatgpt.com/apps/google-drive/connector_gdrive', persist: null };
        const ask = (m) => ({ threadId: c.id, turnId: null, serverName: 'codex_apps', mode: 'form', message: 'Connect Google Drive?', requestedSchema: { type: 'object', properties: {} }, _meta: m });
        let q = nextEvent(c, (ev) => ev.type === 'question');
        let answered = c._server.request('fake/elicit', { params: ask(meta) });
        let ev = await q;
        eq(ev && ev.suggestion, { kind: 'connector', action: 'install', id: 'connector_gdrive', name: 'Google Drive', reason: 'To read the design doc',
          installUrl: 'https://chatgpt.com/apps/google-drive/connector_gdrive' }, 'a connector Codex suggests installing is named on the question, with why and where to install it');
        c.respondQuestion(ev.requestId, { action: 'decline' });
        eq(await answered, { action: 'decline', content: null, _meta: null }, 'and "Not now" declines it');
        q = nextEvent(c, (ev2) => ev2.type === 'question');
        answered = c._server.request('fake/elicit', { params: ask({ ...meta, tool_type: 'plugin', suggest_type: 'enable', tool_id: 'docs@market', tool_name: 'Docs',
          install_url: 'javascript:alert(1)', remote_plugin_id: 'plugin_docs' }) });
        ev = await q;
        eq(ev && ev.suggestion, { kind: 'plugin', action: 'enable', id: 'docs@market', name: 'Docs', reason: 'To read the design doc', remotePluginId: 'plugin_docs' },
          'a plugin is suggested the same way, and an address that is not https is left out');
        c.respondQuestion(ev.requestId, { action: 'accept', content: {} });
        await answered;
        q = nextEvent(c, (ev2) => ev2.type === 'question');
        answered = c._server.request('fake/elicit', { params: ask({ codex_approval_kind: 'tool_suggestion', tool_type: 'connector', tool_id: 'x' }) });
        ev = await q;
        eq(ev && 'suggestion' in ev, false, 'a suggestion missing what Codex\'s page requires stays an ordinary question');
        c.respondQuestion(ev.requestId, { action: 'decline' });
        await answered;
      });

      await section('signing out', async () => {
        const changed = next(engine);
        await engine.signOut({});
        eq(await changed, 'changed', 'signing out changes the account part');
        const v = engine.accountInfo('');
        eq([rowsOf(v), barsOf(v)], [['Sign-in: Not signed in'], []],
          'at once it is signed out, with none of the account\'s limits, credits or tokens left');
        const u = await engine.usageAndBilling('');
        eq([u.signIn.kind, u.limits, u.credits, u.resets, u.tokens, u.links, u.why],
          ['', [], null, null, null, [], 'Not signed in to Codex'], 'Usage & billing then has nothing of the account and says why');
        eq((await engine.serviceTiers({})).available, false, 'and offers no speeds');
      });
      c.dispose();
    } finally { await engine.dispose(); }
  }

  /* ── an API key ── */
  {
    const clock = { at: T0 };
    const log = path.join(tmp('codex-chatgpt-apikey'), 'log.jsonl');
    const engine = engineOf({ account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true, userId: null },
      rateLimits: { error: 'codex account authentication required to read rate limits' }, usage: { error: 'codex account authentication required to read token usage' },
      models, config: { model: 'gpt-test', service_tier: 'fast' } }, log, clock);
    try {
      await section('an API key', async () => {
        const u = await engine.usageAndBilling('');
        eq([u.signIn.kind, u.limits, u.credits, u.resets, u.tokens, u.links, u.why],
          ['apiKey', [], null, null, null, [], 'Codex reads usage and billing only for a ChatGPT sign-in'], 'an API key has no usage and billing of a ChatGPT plan');
        const s = await engine.serviceTiers({});
        eq([s.available, s.tiers, s.selected], [false, [], null], 'nor speeds, which Codex\'s page offers only for a ChatGPT, personal access token or Amazon Bedrock sign-in');
        eq(await engine.modelUpgrade({ model: 'gpt-test' }), null, 'nor the banner of a retiring model, which Codex\'s page shows only for a ChatGPT sign-in');
        eq(await engine.persistentModels({ model: 'gpt-test' }), { models: [{ id: 'gpt-next', model: 'gpt-next', displayName: 'GPT Next', current: false }] },
          'an API key has /persistent with the models that take the persistent effort, and not one Codex marks unavailable');
        const c = await engine.createSession('/w');
        await c._server.request('fake/chatgpt', { account: { account: null, requiresOpenaiAuth: false, userId: null } });
        eq(await engine.persistentModels({ sessionId: c.id }), { models: [] }, 'a model provider that takes no OpenAI sign-in has no /persistent, as Codex\'s model commands are off then');
        /* A personal access token: Codex names it by account/updated's auth mode. */
        await c._server.request('fake/chatgpt', { account: { account: null, requiresOpenaiAuth: true, userId: 'user-9' } });
        const changed = next(engine);
        await c._server.request('fake/notify', { method: 'account/updated', params: { authMode: 'personalAccessToken', planType: 'pro' } });
        await changed;
        eq([(await engine.authState({ sessionId: c.id })).authMethod, (await engine.serviceTiers({ sessionId: c.id })).available], ['personalAccessToken', true],
          'a personal access token is told to the page, and has the speeds, as Codex\'s page offers them for it');
        c.dispose();
      });
    } finally { await engine.dispose(); }
  }
};
