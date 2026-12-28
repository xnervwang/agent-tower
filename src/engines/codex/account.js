// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine's part of the session list's Account & usage section: accountInfo(sessionId) and
 * onDidChangeAccountInfo(fn) of src/engines/contract.js. It gives how Codex is signed in, each rate-limit window's share
 * used and when it resets, the tokens Codex counts for the account, and the model, tokens and context of the
 * conversation in front.
 *
 * Each channel runs its own app-server, which may use another CODEX_HOME and so another account, so each channel's
 * account is read apart: account/read, account/rateLimits/read, account/usage/read and config/read (for the model
 * provider) on its app-server, when accountInfo() asks for a channel that was never read or was read RELOAD_MS ago or
 * more. A provider that takes no OpenAI sign-in is named instead: config.toml's name for it, and its region when it
 * has one. accountInfo() answers at once from the last reading, and onDidChangeAccountInfo's listeners
 * are called once a reading or a notification changes what it would answer. The part is the channel's of the conversation in front, or the default channel's without one.
 *
 * Between readings, account/rateLimits/updated is merged into the last reading, and one that leaves out a window the
 * reading had has the account read again at once, since the window may be gone from the account; account/updated,
 * account/login/completed and a finished account/gatewayOAuth/changed have it read again, at most once every DIRTY_MS.
 * These notifications do not say which app-server sent them: with one running they are its channel's, and with more
 * they are merged into none and have every channel read again. A channel that starts Codex otherwise after the
 * window's channels changed, or is gone, has its reading dropped and read again (channelsChanged). A sign-in the
 * app-server does not tell of, as Codex's login in a terminal, has every channel read again (accountChanged()).
 *
 * A conversation's tokens are the totals of the last thread/tokenUsage/updated Codex sent for it, which it also sends
 * when a conversation is opened again.
 *
 * statusInfo(sessionId) is what Codex's /status shows (statusOf()): the conversation and its subagents, the context
 * left, each window of the main rate limit and of the one named for the conversation's model with the share left and
 * when it resets, and the alert Codex's box shows for a limit nearly used up, read anew when the reading is old.
 * authState(o) is how the channel is signed in, as Codex's page tells its menus (signInOf()); logOutState(o) and
 * logOutChannels() whether Log out is offered for it, as Codex's page enables its Log out except for Amazon Bedrock
 * (logOutOf()).
 *
 * Codex reads the rate limits and the account's tokens only for a ChatGPT sign-in: for an API key, Amazon Bedrock or
 * Google Cloud it answers that a Codex account is needed, and the part has no bars and no token rows of the account.
 * The part has the sign-in, the main limit's windows and the account's tokens; prices, credit balances and other
 * limits are left out. Signing out (account/updated with no auth mode) takes the account's limits and tokens out at
 * once, ahead of the reading it asks for.
 *
 * A model provider with a usage endpoint (a gateway) reports the month's spend in US dollars instead
 * (providerSpendOf()), which Codex's page reads where the conversation's usage is the provider's (usesProviderUsage()):
 * the part has a Monthly spend row of what was spent, and of a finite limit a bar of the share used, marked high from
 * 70% and full once the provider says the limit is reached. /status reads it for the conversation's own thread
 * (account/rateLimits/read with its threadId), and shows it in place of the rate limits; providerSpend(o) gives it to
 * the banner over the message box.
 *
 * usageAndBilling(o) is what Codex's Usage & billing settings show of the account (usageOf()), read anew with the reset
 * credits' details; useLimitReset(o) redeems one of those resets with account/rateLimitResetCredit/consume, which spends
 * something of the user's, so a caller holds the user's yes first. Codex's own page reads more of the same settings from
 * the ChatGPT backend directly (the usage charts, connected app limits, auto-reload, the reset history), which the
 * app-server does not give and which are left out here.
 *
 * The part also carries Codex's Windows sandbox setup (src/engines/codex/windows-sandbox.js): its engine methods, the
 * wrapping of each conversation's calls that start a turn, and its notification.
 *
 * api (src/engines/codex/features.js) is read for ctx (its channels(), and now() for the checks), log, server, open,
 * ownServers and pick.
 */

const crypto = require('crypto');
const windowsSandbox = require('./windows-sandbox');

const RELOAD_MS = 60e3;
/* The least time between a reading and the next one a notification asks for. */
const DIRTY_MS = 10e3;
/* How long the information box waits for a channel's first reading before it shows what there is. */
const SETTLE_MS = 3000;
/* The conversations whose token usage is kept: those of this window's app-servers, the newest last. */
const USAGE_KEEP = 200;

const ACCOUNT_KINDS = { apiKey: 'API key', amazonBedrock: 'Amazon Bedrock', gcp: 'Google Cloud Vertex AI', chatgpt: 'ChatGPT' };
/* account/updated names the sign-in by its auth mode, not by account type. */
const MODE_KINDS = { apikey: 'apiKey', chatgpt: 'chatgpt', chatgptAuthTokens: 'chatgpt', bedrockApiKey: 'amazonBedrock', bedrockAccessKeys: 'amazonBedrock' };
/* Plan names as Codex's own page shows them. Codex names any type not in this table by its parts, each capitalised
   ("edu_plus" is "Edu Plus"); `unknown` gets no Plan line. */
const PLAN_NAMES = { business: 'Enterprise', enterprise: 'Enterprise', enterprise_cbp_automation: 'Enterprise', enterprise_cbp_usage_based: 'Enterprise',
  ent26: 'Enterprise', free: 'Free', free_workspace: 'Free', go: 'Go', guest: 'Free', plus: 'Plus', pro: 'Pro', promax: 'Pro', prolite: 'Pro',
  self_serve_business_prolite: 'Business', self_serve_business_usage_based: 'Business', team: 'Business' };
const REACHED = { rate_limit_reached: 'Reached', workspace_owner_credits_depleted: 'Workspace credits used up', workspace_member_credits_depleted: 'Workspace credits used up',
  workspace_owner_usage_limit_reached: 'Workspace limit reached', workspace_member_usage_limit_reached: 'Workspace limit reached' };
const ACCOUNT_NOTES = new Set(['account/rateLimits/updated', 'account/updated', 'account/login/completed', 'account/gatewayOAuth/changed']);
/* The plan types of a personal ChatGPT plan, for which Codex's Usage & billing offers "View plans", and where it opens. */
const PERSONAL_PLANS = new Set(['free', 'go', 'plus', 'pro', 'prolite', 'promax']);
const PLANS_URL = 'https://chatgpt.com/pricing/';

function planName(type) {
  const t = typeof type === 'string' ? type.trim() : '';
  if (!t || t.toLowerCase() === 'unknown') return '';
  return PLAN_NAMES[t.toLowerCase()] || t.split(/[_-]+/).filter(Boolean).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

/* The leeway Codex's own page allows when it names a window by its length: 5% or a minute for five hours and 30 days,
   a minute for a week. */
const NAMED = [[300, '5h', 0.05], [10080, 'Weekly', 0], [43200, 'Monthly', 0.05]];
function windowName(mins) {
  const m = Number(mins);
  if (mins === null || !Number.isFinite(m) || m <= 0) return 'Limit';
  const near = NAMED.find(([at, , share]) => Math.abs(m - at) <= Math.max(1, at * share));
  if (near) return near[1];
  if (m % 1440 === 0) return `${m / 1440}-day`;
  if (m % 60 === 0) return `${m / 60}h`;
  return `${m}m`;
}

/* `into` with every value of `over` that is not null or missing; windows are replaced whole. */
function mergeLimits(into, over) {
  const out = { ...(into || {}) };
  for (const [k, v] of Object.entries(over || {})) if (v !== null && v !== undefined) out[k] = v;
  return out;
}

const hasWindow = (w) => !!(w && typeof w.usedPercent === 'number' && Number.isFinite(w.usedPercent));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(+v) && v !== null && v !== '' ? +v : NaN);
const count = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n)).replace(/\.0([KM])$/, '$1');
const exact = (n) => Math.round(n).toLocaleString('en-US');
const resetMs = (sec) => (Number.isFinite(num(sec)) && num(sec) > 0 ? num(sec) * 1000 : 0);
const percent = (v) => Math.max(0, Math.min(100, Math.round(v)));

/* The names of the providers Codex knows, for one config.toml gives no name of its own. */
const PROVIDER_NAMES = { 'amazon-bedrock': 'Amazon Bedrock', openai: 'OpenAI (ChatGPT sign-in or an API key)', oss: 'a local open-source model',
  ollama: 'Ollama', lmstudio: 'LM Studio' };

/* { id, name, region } of the model provider in config/read's `config` (the profile's when one is named, as Codex
   resolves it); null without a config. Codex's own default is openai. */
function providerOf(config) {
  if (!config || typeof config !== 'object') return null;
  const id = typeof config.model_provider === 'string' && config.model_provider ? config.model_provider : 'openai';
  const all = config.model_providers && typeof config.model_providers === 'object' ? config.model_providers : {};
  const own = all[id] && typeof all[id] === 'object' ? all[id] : {};
  const aws = own.aws && typeof own.aws === 'object' ? own.aws : {};
  const region = typeof aws.region === 'string' && aws.region ? aws.region : typeof own.region === 'string' ? own.region : '';
  return { id, name: typeof own.name === 'string' && own.name ? own.name : PROVIDER_NAMES[id] || id, region };
}
const providerLine = (p) => (p ? `${p.name}${p.region ? ` · ${p.region}` : ''}` : '');

/* What the Sign-in line says before Codex has answered, as Codex's own list block says it. */
const NOT_KNOWN = 'Not known yet';

/* The Sign-in line as Codex's own list block has it: NOT_KNOWN until Codex has answered, then the kind of sign-in;
   for a provider that takes no OpenAI sign-in, the provider, as Claude Code's part names Amazon Bedrock. */
function signInRows(st) {
  if (!st.read) return [{ label: 'Sign-in', value: NOT_KNOWN }];
  const a = st.account;
  if (!a) {
    if (!st.requiresOpenaiAuth) {
      return [st.provider ? { label: 'Sign-in', value: providerLine(st.provider), tooltip: `The model provider in config.toml (${st.provider.id}), which takes no OpenAI sign-in` }
        : { label: 'Sign-in', value: 'Not needed', tooltip: 'Codex\'s model provider takes no OpenAI sign-in' }];
    }
    return [{ label: 'Sign-in', value: 'Not signed in' }];
  }
  if (a.type === 'chatgpt') {
    const rows = [a.email ? { label: 'Email', value: String(a.email) } : { label: 'Sign-in', value: 'ChatGPT' }];
    const plan = planName(a.planType);
    if (plan) rows.push({ label: 'Plan', value: plan });
    return rows;
  }
  return [{ label: 'Sign-in', value: ACCOUNT_KINDS[a.type] || 'Signed in' }];
}

/* The commands of the part's links, as Claude Code's part has its own. */
const COMMANDS = Object.freeze({ signIn: 'agentTower.chat.signIn', logOut: 'agentTower.chat.logOutOfCodex' });
/* The sign-ins Log out ends, as Codex's own Log out does: a ChatGPT account or an API key. */
const OPENAI_SIGN_INS = new Set(['chatgpt', 'apiKey']);

/* The part's links, as Claude Code's part has them: Sign in while Codex needs an OpenAI sign-in and has none, Log out
   while it is signed in with one, each for the channel `channel` names when there is more than one; none before Codex
   has answered, and none for a provider or a sign-in that takes no OpenAI account, nor where Codex's page offers no
   Log out (logOutOf()). */
function linksOf(st, channel = '') {
  if (!st.read) return [];
  const named = channel ? [channel] : [];
  const a = st.account;
  if (!a) return st.requiresOpenaiAuth ? [{ label: 'Sign in', command: COMMANDS.signIn, arguments: ['codex', ...named] }] : [];
  return OPENAI_SIGN_INS.has(a.type) && logOutOf(st).offered ? [{ label: 'Log out', command: COMMANDS.logOut, arguments: named }] : [];
}

/* A bar for each window of the main limit, named "<window> limit" ("Limit" for a window with no length). */
function barsOf(st) {
  const limits = st.limits || {};
  return [limits.primary, limits.secondary].filter(hasWindow).map((w) => {
    const name = windowName(w.windowDurationMins);
    return { label: name === 'Limit' ? name : `${name} limit`, percent: percent(w.usedPercent), resetsAt: resetMs(w.resetsAt) };
  });
}

/* The model provider in config/read's `config` as far as usesProviderUsage() needs it: { modelProvider, ownOpenai },
   ownOpenai whether config.toml defines a provider of its own named openai; null without a config. */
function usageConfigOf(config) {
  if (!config || typeof config !== 'object') return null;
  const all = config.model_providers && typeof config.model_providers === 'object' ? config.model_providers : {};
  return { modelProvider: typeof config.model_provider === 'string' && config.model_provider ? config.model_provider : '',
    ownOpenai: Object.prototype.hasOwnProperty.call(all, 'openai') };
}

/*
 * Whether a conversation's usage is its model provider's rather than the ChatGPT account's, as Codex's page decides
 * it: its thread runs on a provider other than openai (`threadProvider`, '' when not known), or the provider config.toml
 * names (the thread's, else the default one) is another than openai or an openai config.toml defines itself.
 * `config` is usageConfigOf()'s; without one the usage is the account's.
 */
function usesProviderUsage(threadProvider, config) {
  const own = typeof threadProvider === 'string' ? threadProvider : '';
  if (own && own !== 'openai') return true;
  if (!config) return false;
  const id = own || config.modelProvider || 'openai';
  return id !== 'openai' || config.ownOpenai === true;
}

/* An amount in US dollars as Codex's page writes it: two decimals, and three significant digits below a cent; '' for
   one that is not a number. */
function usd(raw) {
  const n = Number(raw);
  if (raw === null || raw === '' || !Number.isFinite(n)) return '';
  const a = Math.abs(n);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2,
    ...(a > 0 && a < 0.01 ? { maximumSignificantDigits: 3 } : {}) }).format(n);
}

/*
 * The model provider's spend this month in account/rateLimits/read's answer `r`, as Codex's page takes it: an answer
 * for no ChatGPT account (no accountId) whose limit is in US dollars and says whether it is reached. { provider, name,
 * used, limit, unlimited, remainingPercent, usedPercent, resetsAt, reached }: provider the limit's id, name its name
 * (the id without one), used and limit the amounts as Codex's page writes them (limit '' when there is none),
 * resetsAt in epoch milliseconds. Null for any other answer.
 */
function providerSpendOf(r) {
  if (!r || typeof r !== 'object' || (r.accountId !== null && r.accountId !== undefined)) return null;
  const snap = r.rateLimits && typeof r.rateLimits === 'object' ? r.rateLimits : null;
  const cap = snap && snap.individualLimit && typeof snap.individualLimit === 'object' ? snap.individualLimit : null;
  if (!cap || typeof cap !== 'object' || cap.unit !== 'usd' || !snap.limitId || typeof snap.spendControlReached !== 'boolean') return null;
  const used = usd(cap.used);
  if (!used) return null;
  const unlimited = cap.limit === 'unlimited';
  const limit = unlimited ? '' : usd(cap.limit);
  if (!unlimited && !limit) return null;
  const left = Number.isFinite(num(cap.remainingPercent)) ? Math.max(0, Math.min(100, Math.round(num(cap.remainingPercent)))) : 0;
  return { provider: String(snap.limitId), name: String(snap.limitName || snap.limitId), used, limit, unlimited, remainingPercent: left, usedPercent: 100 - left,
    resetsAt: resetMs(cap.resetsAt), reached: snap.spendControlReached };
}

/* The thresholds of a finite monthly limit Codex's page warns at, the highest first. */
const SPEND_THRESHOLDS = Object.freeze([85, 70]);
/* The threshold `spend` (providerSpendOf()'s) has crossed, or null: none for no limit or below 70% used. */
const spendThreshold = (spend) => (!spend || spend.unlimited ? null : SPEND_THRESHOLDS.find((t) => spend.usedPercent >= t) || null);

/* What a provider's spend is, in Codex's /status words: "<used> of <limit> used", or "<used> used · No limit". */
const spendWords = (spend) => (spend.unlimited ? `${spend.used} used · No limit` : `${spend.used} of ${spend.limit} used`);

/* The part's row and bar of the provider's spend: the row says what was spent, the bar the share used of a finite limit
   and when it resets, high once a threshold is crossed and full once the provider says the limit is reached, with
   Codex's words for each in its tooltip. */
function spendRowsOf(spend) {
  if (!spend) return { rows: [], bars: [] };
  const rows = [{ label: 'Monthly spend', value: spendWords(spend) }];
  if (spend.unlimited) return { rows, bars: [] };
  const high = spendThreshold(spend);
  const tooltip = spend.reached ? `${spend.name} spending limit reached` : high ? `You\u2019re approaching the ${spend.name} spending limit` : '';
  return { rows, bars: [{ label: 'Monthly spend', percent: spend.usedPercent, resetsAt: spend.resetsAt, level: spend.reached ? 'full' : high ? 'high' : 'normal',
    ...(tooltip ? { tooltip } : {}) }] };
}

/* The provider's spend in channel reading `st`, where its usage is the provider's by config.toml's provider. */
const channelSpend = (st) => (st && st.read && usesProviderUsage('', st.usageConfig) ? providerSpendOf({ accountId: st.accountId, rateLimits: st.limits }) : null);

/* `today` is the day of Codex's daily buckets to show, as YYYY-MM-DD. */
function tokenRows(st, today) {
  const rows = [];
  const usage = st.usage || {};
  const days = Array.isArray(usage.dailyUsageBuckets) ? usage.dailyUsageBuckets : [];
  /* A startDate may carry a time of day. */
  const bucket = today ? days.find((d) => d && String(d.startDate || '').slice(0, 10) === today) : null;
  if (bucket && Number.isFinite(num(bucket.tokens))) rows.push({ label: 'Tokens today', value: exact(num(bucket.tokens)) });
  const total = num(usage.summary && usage.summary.lifetimeTokens);
  if (Number.isFinite(total) && total > 0) rows.push({ label: 'Tokens in all', value: exact(total) });
  return rows;
}

/* The conversation's rows: `conv` is { title } of the open conversation or null, `usage` its last token usage
   { total, last, window } or null. Its one row is the tokens Codex counted for it, none before it counted any. */
function conversationOf(conv, usage) {
  if (!conv && !usage) return undefined;
  const rows = [];
  const t = usage && usage.total;
  if (t) {
    const n = (k) => (Number.isFinite(num(t[k])) ? num(t[k]) : 0);
    rows.push({ label: 'Tokens', value: `${count(n('inputTokens'))} in · ${count(n('outputTokens'))} out`,
      tooltip: `Cached input ${count(n('cachedInputTokens'))}, cache write ${count(n('cacheWriteInputTokens'))}, reasoning ${count(n('reasoningOutputTokens'))}; ${exact(n('totalTokens'))} in all` });
  }
  return { title: (conv && conv.title) || 'New conversation', rows };
}

/*
 * The part, from one channel's reading: { rows, bars, links, conversation? } as docs/protocol.md has it. `state` is
 * { read, failed, account, requiresOpenaiAuth, limits, byId, allowed, usage, accountId, usageConfig }: limits the
 * rate-limit snapshot, byId the other limits' snapshots by limit id, allowed Codex's ordinaryUsageAllowed, accountId the
 * reading's, usageConfig usageConfigOf()'s. `channel` names it when there is more than one, `conv` and `usage` are the
 * conversation in front's (conversationOf()), and `today` the day of the token rows. A model provider's spend
 * (channelSpend()) adds its row after the tokens and its bar after the windows (spendRowsOf()).
 */
function viewOf({ state, channel = '', conv = null, usage = null, today = '' } = {}) {
  const st = state || {};
  const rows = [];
  if (channel) rows.push({ label: 'Channel', value: channel });
  rows.push(...signInRows(st));
  if (st.read) rows.push(...tokenRows(st, today));
  const spend = spendRowsOf(channelSpend(st));
  rows.push(...spend.rows);
  const conversation = conversationOf(conv, usage);
  return { rows: rows.slice(0, 12), bars: st.read ? [...barsOf(st), ...spend.bars].slice(0, 4) : [], links: linksOf(st, channel), ...(conversation ? { conversation } : {}) };
}

/* A length of `m` minutes that Codex's /status names by months or years: within 5% of a whole number of them. */
function longSpan(m) {
  for (const [at, unit] of [[525600, 'year'], [43200, 'month']]) {
    const k = Math.round(m / at);
    if (k > 0 && m >= 0.95 * k * at && m <= 1.05 * k * at) return [k, unit];
  }
  return null;
}

/* What a rate-limit window is called in Codex's /status: "5 hour limit", "Weekly limit", else "<length> usage limit". */
function limitLabel(mins) {
  const m = Number(mins);
  if (mins === null || mins === undefined || !Number.isFinite(m) || m <= 0) return 'Rate limit';
  if (m >= 300 * 0.95 && m <= 300 * 1.05) return '5 hour limit';
  if (Math.abs(m - 10080) <= 1) return 'Weekly limit';
  const [n, unit] = longSpan(m) || (m % 1440 === 0 ? [m / 1440, 'day'] : m % 60 === 0 ? [m / 60, 'hour'] : [m, 'minute']);
  return `${new Intl.NumberFormat('en-US', { style: 'unit', unit }).format(n)} usage limit`;
}

/* A limit's or a model's name as Codex's /status matches the two: lower case, each run of "_", space and "." a "-". */
const limitKey = (v) => {
  const k = typeof v === 'string' ? v.trim().toLowerCase().replace(/[_\s.]+/g, '-') : '';
  return k || null;
};
const isCodexLimit = (v) => v === null || v === undefined || String(v).trim().toLowerCase() === 'codex';

/* The alert Codex's /status shows for limit snapshot `snap`: the window of the two used most, once 90% of it is used. */
function alertOf(snap) {
  const p = (snap && snap.primary) || null;
  const s = (snap && snap.secondary) || null;
  const pu = num(p && p.usedPercent) || 0;
  const su = num(s && s.usedPercent) || 0;
  const pm = num(p && p.windowDurationMins) || 0;
  const sm = num(s && s.windowDurationMins) || 0;
  const most = Math.max(pu, su);
  if (most < 90) return null;
  const [used, mins, w] = su > pu || (pu === su && sm > pm) ? [su, sm, s] : [pu, pm, p];
  return { severity: most >= 100 ? 'blocked' : 'warning', usedPercent: used, remainingPercent: Math.min(Math.max(100 - used, 0), 100),
    windowMins: mins > 0 ? mins : null, window: limitLabel(mins), resetsAt: resetMs(w && w.resetsAt) };
}

/*
 * What Codex's /status shows, from one channel's reading `state` (viewOf()): { sessionId, threadIds, channel, context,
 * limits, alert, reached, spendCapReached, rateLimitUpsell, why }. `threadIds` are the conversation's subagents,
 * `context` { used, window, percentLeft } as of its last call or null, and `limits` the windows with a length of the
 * main limit and of the limit named for `model` (the conversation's), or without a model the one Codex names in use
 * when it is not the main one: { limitId, limitName, section, windowMins, label, usedPercent, remainingPercent,
 * resetsAt }, `section` the heading Codex puts over another limit's windows ("<name> limit:") and resetsAt in epoch
 * milliseconds, 0 when Codex gives none. `alert` is { severity, usedPercent, remainingPercent, windowMins, window,
 * resetsAt } of the limit Codex's box warns about, or null. `why` says why there are no limits ('' when there are).
 * `spend` is the model provider's spend for the conversation (providerSpendOf()), or null: Codex's /status shows it in
 * place of the rate limits, so with it there are no limits and no alert. `providerUsage` says the conversation's usage
 * is its model provider's (usesProviderUsage()): without a spend Codex's /status then has no limits either, as the
 * channel's are another account's, and says the rate limit is unavailable.
 */
function statusOf({ state, sessionId = '', threadIds = [], usage = null, channel = '', model = '', spend = null, providerUsage = false } = {}) {
  const st = spend || providerUsage ? { ...(state || {}), limits: null, byId: null } : state || {};
  const main = st.limits || {};
  const mainId = main.limitId || 'codex';
  /* Codex's choice of limits: the main one, and the one whose name is the model's, or the one in use. */
  const inUse = limitKey(main.limitName);
  const want = limitKey(model) || (inUse && !isCodexLimit(inUse) ? inUse : null);
  const entries = [{ limitId: mainId, limitName: null, snap: main, blocked: !!main.rateLimitReachedType || st.allowed === false || main.spendControlReached === true }];
  for (const [lid, snap] of Object.entries(st.byId || {})) {
    if (lid === mainId || !snap) continue;
    const name = snap.limitName || lid;
    if (want && limitKey(name) === want) entries.push({ limitId: lid, limitName: name, snap, blocked: !!snap.rateLimitReachedType });
  }
  const limits = [];
  for (const { limitId, limitName, snap } of entries) {
    for (const w of [snap.primary, snap.secondary]) {
      const mins = num(w && w.windowDurationMins);
      if (!hasWindow(w) || !(mins > 0)) continue;
      const used = percent(w.usedPercent);
      limits.push({ limitId, limitName: limitName || null, section: limitName ? `${String(limitName).replace(/_/g, '-')} limit:` : '',
        windowMins: mins, label: limitLabel(mins), usedPercent: used, remainingPercent: 100 - used, resetsAt: resetMs(w.resetsAt) });
    }
  }
  /* The alert is the main limit's unless it is free and the model's or the one in use is used up. */
  const [first, ...more] = entries;
  const blockedOther = first.blocked ? null : more.find((e) => e.blocked && limitKey(e.limitName) === limitKey(model))
    || more.find((e) => e.blocked && !isCodexLimit(e.limitName) && limitKey(e.limitName) === inUse) || null;
  const alert = st.read && st.limits ? alertOf((blockedOther || first).snap) : null;
  /* The context in use is the last call's total tokens, input and output together, as in Codex's /status (the input
     alone where Codex gives no total), capped at the context window. */
  let context = null;
  const last = usage && usage.last;
  const total = num(last && last.totalTokens);
  const counted = Number.isFinite(total) ? total : num(last && last.inputTokens);
  if (usage && usage.window > 0 && Number.isFinite(counted) && counted >= 0) {
    const used = Math.min(counted, usage.window);
    context = { used, window: usage.window, percentLeft: Math.max(0, 100 - Math.round(used / usage.window * 100)) };
  }
  const a = st.account;
  const why = limits.length || spend ? ''
    : providerUsage && st.read ? 'The model provider reported no usage for this conversation'
    : !st.read ? (st.failed ? `Codex could not be asked: ${String(st.failed).slice(0, 200)}` : 'Codex has not been read yet')
      : !a || a.type !== 'chatgpt' ? 'Codex reads rate limits only for a ChatGPT sign-in' : 'Codex reported no rate limits';
  return { sessionId, threadIds: (Array.isArray(threadIds) ? threadIds : []).filter((t) => t && t !== sessionId), channel, context, limits, alert,
    reached: REACHED[main.rateLimitReachedType] || (st.allowed === false ? 'Reached' : ''), spendCapReached: spend ? spend.reached : main.spendControlReached === true,
    rateLimitUpsell: upsellOf(st), why, spend: spend || null };
}

/* The banner the ChatGPT backend gives with a reading (rateLimitUpsell), as Codex gives it, or null. */
const upsellOf = (st) => (st && st.upsell && typeof st.upsell === 'object' && !Array.isArray(st.upsell) ? st.upsell : null);

/*
 * How the channel is signed in, as Codex's page tells its menus (its authState): { channel, authMethod, openAIAuth,
 * requiresAuth, email, planType, planName, workspace, userId }. openAIAuth is the OpenAI sign-in ('chatgpt', 'apikey',
 * 'personalAccessToken') or null, authMethod that or 'amazonBedrock' / 'gcp' for those accounts, null signed out;
 * requiresAuth whether Codex needs an OpenAI sign-in, true until Codex has said. A personal access token is known from
 * account/updated's auth mode, as account/read has no account type of its own for it.
 */
function signInOf(st, channel = '') {
  const s = st || {};
  const a = s.read ? s.account : null;
  const type = a ? String(a.type || '') : '';
  const openAIAuth = !s.read ? null : s.authMode === 'personalAccessToken' ? 'personalAccessToken' : type === 'apiKey' ? 'apikey' : type === 'chatgpt' ? 'chatgpt' : null;
  const authMethod = type === 'amazonBedrock' || type === 'gcp' ? type : openAIAuth;
  const chatgpt = type === 'chatgpt';
  return {
    channel,
    authMethod,
    openAIAuth,
    requiresAuth: s.read ? s.requiresOpenaiAuth !== false : true,
    email: chatgpt && a.email ? String(a.email) : null,
    planType: chatgpt && a.planType ? String(a.planType) : null,
    planName: chatgpt ? planName(a.planType) || null : null,
    workspace: chatgpt && a.workspaceName ? String(a.workspaceName) : null,
    userId: authMethod === 'personalAccessToken' && s.userId ? String(s.userId) : null,
  };
}

/*
 * Whether Log out is offered for one channel's reading `st`: with an OpenAI sign-in while the model provider needs one,
 * as Codex's page enables its Log out; not with Amazon Bedrock, Google Cloud Vertex AI, a model provider that takes no
 * OpenAI sign-in, or no sign-in at all. Codex's page offers Log out for Amazon Bedrock too, but Codex's account/logout
 * then takes the Bedrock provider out of config.toml (model_provider, model and the provider's table), and its sign-in
 * page has no way back to Bedrock, so it is left out here. { channel, read, offered, why }: offered is null before the
 * channel is read, `why` says why it is not offered, naming the channel when `named`.
 */
function logOutOf(st, channel = '', { named = false } = {}) {
  const s = st || {};
  if (!s.read) return { channel, read: false, offered: null, why: '' };
  const a = signInOf(s, channel);
  const on = named && channel ? ` on the channel ${channel}` : '';
  if (a.authMethod === 'amazonBedrock') {
    return { channel, read: true, offered: false, why: `Codex uses Amazon Bedrock${on}. Logging out would take its Amazon Bedrock settings out of config.toml, so Log out is not offered.` };
  }
  if (a.requiresAuth && !!a.openAIAuth) return { channel, read: true, offered: true, why: '' };
  if (a.requiresAuth && !a.authMethod) return { channel, read: true, offered: false, why: `Codex is not signed in${on}.` };
  const p = s.provider && s.provider.id !== 'openai' ? providerLine(s.provider) : '';
  const what = a.authMethod === 'gcp' ? ACCOUNT_KINDS.gcp : p || 'a model provider';
  return { channel, read: true, offered: false, why: `Codex uses ${what}${on}, which takes no OpenAI sign-in, so there is nothing to log out of.` };
}

const ms = (sec) => (Number.isFinite(num(sec)) && num(sec) > 0 ? num(sec) * 1000 : null);
const textOr = (v) => (typeof v === 'string' ? v : null);

/*
 * What Codex's Usage & billing settings show of the account, from one channel's reading `state` (viewOf()):
 * { channel, signIn, limits, reached, spendCapReached, usageAllowed, spendCap, credits, resets, tokens, links,
 * rateLimitUpsell, why }.
 *   signIn      { kind, email, plan, planName, workspace, required }: kind the account's type ('' signed out), plan its
 *               plan type, required whether Codex needs an OpenAI sign-in
 *   limits      every window of every limit, the main one first, in the shape of statusOf()'s
 *   rateLimitUpsell  the banner the ChatGPT backend gave with the reading, its keys as Codex gives them, or null
 *   usageAllowed Codex's ordinaryUsageAllowed, null when it gives none
 *   spendCap    { used, limit, unit, remainingPercent, resetsAt, unlimited } of a provider's spend cap, or null
 *   credits     { hasCredits, unlimited, balance } or null
 *   resets      { available, credits: [{ id, title, description, resetType, status, grantedAt, expiresAt }] or null when
 *               only the count is known }, or null
 *   tokens      { today, lifetime, peakDaily, currentStreakDays, longestStreakDays, daily: [{ date, tokens }] } or null
 *   links       [{ id, label, url }]: 'plans' for a personal plan
 *   why         why there is no usage of a ChatGPT plan, '' when there is
 * Times are epoch milliseconds; `today` is the day of the daily buckets to call today, as YYYY-MM-DD.
 */
function usageOf({ state, channel = '', today = '' } = {}) {
  const st = state || {};
  const a = st.read ? st.account : null;
  const chatgpt = !!(a && a.type === 'chatgpt');
  const status = statusOf({ state: st, channel });
  const limits = st.limits || {};
  /* Every window of every limit, the main one first, for the settings to sort into their sections. */
  const all = [];
  const add = (w, limitId, limitName) => {
    if (!hasWindow(w)) return;
    const used = percent(w.usedPercent);
    const mins = num(w.windowDurationMins);
    all.push({ limitId, limitName: limitName || null, section: limitName ? `${String(limitName).replace(/_/g, '-')} limit:` : '',
      windowMins: Number.isFinite(mins) && mins > 0 ? mins : null, label: limitLabel(w.windowDurationMins), usedPercent: used, remainingPercent: 100 - used,
      resetsAt: resetMs(w.resetsAt) });
  };
  const mainId = limits.limitId || 'codex';
  add(limits.primary, mainId, null);
  add(limits.secondary, mainId, null);
  for (const [lid, snap] of Object.entries(st.byId || {})) {
    if (lid === mainId || !snap) continue;
    add(snap.primary, lid, snap.limitName || lid);
    add(snap.secondary, lid, snap.limitName || lid);
  }
  const cap = limits.individualLimit;
  const r = st.resets;
  const usage = st.usage || {};
  const sum = usage.summary || {};
  const days = Array.isArray(usage.dailyUsageBuckets) ? usage.dailyUsageBuckets.filter((d) => d && Number.isFinite(num(d.tokens))) : [];
  const todays = days.find((d) => String(d.startDate || '').slice(0, 10) === today);
  const tokensOf = (v) => (Number.isFinite(num(v)) ? num(v) : null);
  const tokens = st.usage ? { today: todays ? num(todays.tokens) : null, lifetime: tokensOf(sum.lifetimeTokens), peakDaily: tokensOf(sum.peakDailyTokens),
    currentStreakDays: tokensOf(sum.currentStreakDays), longestStreakDays: tokensOf(sum.longestStreakDays),
    daily: days.map((d) => ({ date: String(d.startDate).slice(0, 10), tokens: num(d.tokens) })) } : null;
  const why = !st.read ? (st.failed ? `Codex could not be asked: ${String(st.failed).slice(0, 200)}` : 'Codex has not been read yet')
    : !a ? 'Not signed in to Codex' : !chatgpt ? 'Codex reads usage and billing only for a ChatGPT sign-in' : '';
  return {
    channel,
    signIn: { kind: a ? String(a.type || '') : '', email: a && a.email ? String(a.email) : null, plan: a && a.planType ? String(a.planType) : null,
      planName: a ? planName(a.planType) || null : null, workspace: a && a.workspaceName ? String(a.workspaceName) : null, required: !!st.requiresOpenaiAuth },
    limits: all,
    reached: status.reached,
    spendCapReached: status.spendCapReached,
    usageAllowed: typeof st.allowed === 'boolean' ? st.allowed : null,
    spendCap: cap && typeof cap === 'object' ? { used: String(cap.used), limit: String(cap.limit), unit: cap.unit === 'usd' ? 'usd' : 'credits',
      remainingPercent: num(cap.remainingPercent), resetsAt: resetMs(cap.resetsAt), unlimited: cap.limit === 'unlimited' } : null,
    credits: limits.credits && typeof limits.credits === 'object' ? { hasCredits: limits.credits.hasCredits === true, unlimited: limits.credits.unlimited === true,
      balance: textOr(limits.credits.balance) } : null,
    resets: r && typeof r === 'object' ? { available: Number.isFinite(num(r.availableCount)) ? num(r.availableCount) : 0,
      credits: Array.isArray(r.credits) ? r.credits.filter((c) => c && typeof c.id === 'string').map((c) => ({ id: c.id, title: textOr(c.title), description: textOr(c.description),
        resetType: String(c.resetType || 'unknown'), status: String(c.status || 'unknown'), grantedAt: ms(c.grantedAt), expiresAt: ms(c.expiresAt) })) : null } : null,
    tokens,
    links: chatgpt && PERSONAL_PLANS.has(String(a.planType || '').toLowerCase()) ? [{ id: 'plans', label: 'View plans', url: PLANS_URL }] : [],
    rateLimitUpsell: upsellOf(st),
    why,
  };
}

/* An idempotency key for one attempt at using a reset, as Codex asks (a UUID). */
const attemptKey = () => (typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'));

function create(api) {
  const ctx = api.ctx || {};
  const now = typeof ctx.now === 'function' ? ctx.now : Date.now;
  const log = (line) => { try { api.log(`account: ${line}`); } catch (_) { /* not logged */ } };
  const states = new Map();
  const tokens = new Map();
  const listeners = new Set();
  /* The last part accountInfo() gave, to tell when it would give another. */
  let asked = null;
  const said = new Map();
  /* Logs a failed read once until it fails otherwise. */
  const sayOnce = (key, text) => { if (said.get(key) !== text) { said.set(key, text); log(text); } };

  const stateOf = (name) => {
    if (!states.has(name)) {
      states.set(name, { read: false, failed: '', account: null, requiresOpenaiAuth: false, userId: null, authMode: null, limits: null, byId: null, allowed: null, usage: null,
        resets: null, upsell: null, provider: null, accountId: null, usageConfig: null, loadedAt: 0, loading: null, dirty: false });
    }
    return states.get(name);
  };
  const channelNames = () => {
    try {
      const list = typeof ctx.channels === 'function' ? ctx.channels() : [];
      return Array.isArray(list) ? list.map((c) => c && c.name).filter(Boolean) : [];
    } catch (_) { return []; }
  };
  const convOf = (id) => (id && api.open.get(id)) || null;
  const channelOf = (id) => { const c = convOf(id); return c ? c._channel : api.pick().name; };
  /* The channel `o` names: a conversation's id, or { sessionId?, channel? }. */
  const nameOf = (o) => {
    if (typeof o === 'string') return channelOf(o);
    const id = o && typeof o.sessionId === 'string' ? o.sessionId : '';
    if (convOf(id)) return channelOf(id);
    return api.pick(o && typeof o.channel === 'string' && o.channel ? o.channel : undefined).name;
  };
  const live = () => { try { return api.ownServers(); } catch (_) { return []; } };
  const isLive = (name) => live().some((s) => s.name === name);
  function convInfo(c) {
    try {
      const effort = (c.options().find((o) => o.id === 'effort') || {}).value || '';
      return { title: String(c.title || ''), model: String(c.getModel() || '').replace(/^codex\//, ''), effort: String(effort) };
    } catch (_) { return { title: '', model: '', effort: '' }; }
  }

  function partOf(id) {
    const name = channelOf(id);
    const c = convOf(id);
    return viewOf({ state: stateOf(name), channel: channelNames().length > 1 ? name : '', conv: c ? convInfo(c) : null, usage: (id && tokens.get(id)) || null,
      today: new Date(now()).toISOString().slice(0, 10) });
  }

  /* The sign-in and the usage banner of every channel read, which the conversation pages show beside the part. */
  let shownKey = '';
  const shown = () => JSON.stringify([...states].map(([n, st]) => [n, signInOf(st), upsellOf(st)]));
  function fire() {
    const others = shown();
    const part = asked ? JSON.stringify(partOf(asked.id)) : '';
    if ((!asked || part === asked.key) && others === shownKey) return;
    if (asked) asked.key = part;
    shownKey = others;
    for (const fn of [...listeners]) { try { fn(); } catch (e) { log(`listener: ${e.message}`); } }
  }

  /* Reads channel `name`'s account, starting its app-server when it has none running, as listing the conversations
     does. */
  function load(name, { detail = false } = {}) {
    const st = stateOf(name);
    if (st.loading && !detail) return st.loading;
    st.dirty = false;
    /* A detailed reading asked for while another runs follows it, so that it is the last one taken in. */
    const before = st.loading;
    const reading = (async () => {
      if (before) await before.catch(() => {});
      let s;
      try { s = await api.server(name); } catch (e) {
        st.failed = e.message;
        st.loadedAt = now();
        sayOnce(`${name}:server`, `channel ${name}: ${e.message}`);
        return;
      }
      const one = (method, params) => s.request(method, params).then((result) => ({ result }), (error) => ({ error }));
      /* The reset credits' details are shown only by Usage & billing, and their lookup is a request of its own. */
      const [a, l, u, c] = await Promise.all([one('account/read', {}), one('account/rateLimits/read', detail ? {} : { excludeResetCreditDetails: true }), one('account/usage/read', {}),
        one('config/read', { includeLayers: false })]);
      st.loadedAt = now();
      if (a.result) {
        st.account = a.result.account || null;
        st.requiresOpenaiAuth = !!a.result.requiresOpenaiAuth;
        st.userId = typeof a.result.userId === 'string' && a.result.userId ? a.result.userId : null;
        st.read = true;
        st.failed = '';
      } else {
        if (!st.read) st.failed = a.error.message;
        sayOnce(`${name}:account`, `channel ${name}: account/read: ${a.error.message}`);
      }
      const r = l.result;
      st.limits = r && r.rateLimits ? r.rateLimits : null;
      st.byId = r && r.rateLimitsByLimitId && typeof r.rateLimitsByLimitId === 'object' ? r.rateLimitsByLimitId : null;
      st.allowed = r && typeof r.ordinaryUsageAllowed === 'boolean' ? r.ordinaryUsageAllowed : null;
      st.upsell = r && r.rateLimitUpsell && typeof r.rateLimitUpsell === 'object' && !Array.isArray(r.rateLimitUpsell) ? r.rateLimitUpsell : null;
      st.accountId = r && r.accountId !== null && r.accountId !== undefined ? String(r.accountId) : null;
      /* A background read keeps the details an earlier detailed one gave, while the count stays the same. */
      const resets = r && r.rateLimitResetCredits && typeof r.rateLimitResetCredits === 'object' ? r.rateLimitResetCredits : null;
      st.resets = resets && !Array.isArray(resets.credits) && st.resets && Array.isArray(st.resets.credits) && st.resets.availableCount === resets.availableCount
        ? st.resets : resets;
      if (l.error) sayOnce(`${name}:limits`, `channel ${name}: account/rateLimits/read: ${l.error.message}`);
      st.usage = u.result || null;
      if (u.error) sayOnce(`${name}:usage`, `channel ${name}: account/usage/read: ${u.error.message}`);
      /* The provider is kept from the last reading that had it. */
      if (c.result) { st.provider = providerOf(c.result.config); st.usageConfig = usageConfigOf(c.result.config); }
    })().catch((e) => log(`channel ${name}: ${e.message}`)).finally(() => {
      if (st.loading === reading) st.loading = null;
      fire();
    });
    st.loading = reading;
    return reading;
  }

  /* Channel `name`'s reading is old: read again now when its app-server runs and it was read DIRTY_MS ago or more, else
     by the next accountInfo() once it was. `soon` is false for a reading that may have lost a window, which is read
     again at once. */
  function touch(name, { soon = true } = {}) {
    const st = stateOf(name);
    st.dirty = true;
    if (!soon) st.loadedAt = Math.min(st.loadedAt, now() - RELOAD_MS);
    if (st.loadedAt && !st.loading && now() - st.loadedAt >= DIRTY_MS && isLive(name)) load(name);
  }

  /* Merges a sparse rate-limit update into reading `st`, true when it leaves out a window the reading had, which may be
     gone from the account. */
  function heardLimits(st, snap) {
    const mainId = (st.limits && st.limits.limitId) || 'codex';
    const id = snap.limitId || mainId;
    if (id !== mainId) {
      st.byId = { ...(st.byId || {}), [id]: mergeLimits(st.byId && st.byId[id], snap) };
      return false;
    }
    const gone = ['primary', 'secondary'].some((k) => hasWindow(st.limits && st.limits[k]) && !hasWindow(snap[k]));
    st.limits = mergeLimits(st.limits, snap);
    return gone;
  }

  /* Each conversation's own reading of its provider's spend, by its id: { at, spend, loading }, the newest last. */
  const spends = new Map();
  const waitsForFirst = (c) => { try { return !!c && typeof c.standsBy === 'function' && c.standsBy() === true; } catch (_) { return false; } };
  /*
   * A Promise of the provider's spend for conversation `id` (providerSpendOf()), or null where its usage is the ChatGPT
   * account's (usesProviderUsage()). A conversation with a thread whose provider is not openai, or whose config.toml
   * defines its own, is read for its thread (account/rateLimits/read with its threadId, on the app-server that loaded
   * it), again once that reading is DIRTY_MS old or `fresh`; any other is the channel's reading, which `fresh` asks to
   * be read again as its notifications do (touch(), at most every DIRTY_MS). Which of the two it is comes from the
   * channel's last reading: the channel is read first only when it never was, or at once with `channelFresh` (Check
   * again), so that a conversation whose usage is the account's costs no request. A read Codex refuses, as for a thread
   * whose provider reports no usage, is no spend.
   */
  async function spendOf(id, { fresh = false, channelFresh = false } = {}) {
    const name = channelOf(id);
    const st = stateOf(name);
    if (channelFresh || !st.loadedAt) await load(name);
    const c = convOf(id);
    const thread = c && !waitsForFirst(c) ? c : null;
    const own = thread && typeof thread._modelProvider === 'string' ? thread._modelProvider : '';
    if (!usesProviderUsage(own, st.usageConfig)) return null;
    if (!thread) {
      if (fresh && !channelFresh) touch(name);
      return channelSpend(st);
    }
    /* A reading under way serves one that need not be new; one asked anew follows it, as the reading may have started
       before what made it old (a turn's end). */
    let kept = spends.get(id);
    if (kept && kept.loading) {
      if (!fresh) return kept.loading;
      await kept.loading;
      kept = spends.get(id);
      if (kept && kept.loading) return kept.loading;
    }
    if (kept && !fresh && kept.at && now() - kept.at < DIRTY_MS) return kept.spend;
    const reading = (async () => {
      try {
        const s = thread._server && typeof thread._server.request === 'function' ? thread._server : await api.server(name);
        return providerSpendOf(await s.request('account/rateLimits/read', { threadId: id, excludeResetCreditDetails: true }));
      } catch (e) {
        sayOnce(`${name}:spend`, `channel ${name}: account/rateLimits/read for a conversation: ${e.message}`);
        return null;
      }
    })();
    spends.delete(id);
    spends.set(id, { at: kept ? kept.at : 0, spend: kept ? kept.spend : null, loading: reading });
    const spend = await reading;
    spends.delete(id);
    spends.set(id, { at: now(), spend, loading: null });
    if (spends.size > USAGE_KEEP) spends.delete(spends.keys().next().value);
    return spend;
  }
  /* Every conversation's reading of its spend is old. */
  const spendsOld = () => { for (const r of spends.values()) r.at = 0; };

  function onNotification(method, p, channel) {
    if (method === 'thread/tokenUsage/updated') {
      const id = String((p && p.threadId) || '');
      const u = p && p.tokenUsage;
      if (!id || !u || !u.total) return;
      tokens.delete(id);
      tokens.set(id, { total: u.total, last: u.last || null, window: num(u.modelContextWindow) > 0 ? num(u.modelContextWindow) : 0 });
      if (tokens.size > USAGE_KEEP) tokens.delete(tokens.keys().next().value);
      fire();
      return;
    }
    if (method === 'thread/deleted') { tokens.delete(String((p && p.threadId) || '')); spends.delete(String((p && p.threadId) || '')); return; }
    if (!ACCOUNT_NOTES.has(method) || !p) return;
    /* A provider's spend may have moved, or another sign-in has another. */
    spendsOld();
    if (method === 'account/gatewayOAuth/changed' && p.status !== 'succeeded' && p.status !== 'failed') return;
    const running = live();
    const name = channel && running.some((r) => r.name === channel) ? channel : running.length === 1 ? running[0].name : '';
    const st = name ? stateOf(name) : null;
    if (method === 'account/rateLimits/updated') {
      if (!p.rateLimits || typeof p.rateLimits !== 'object') return;
      if (st) {
        if (heardLimits(st, p.rateLimits)) touch(name, { soon: false });
      } else for (const n of [...states.keys()]) touch(n);
    } else {
      if (st && method === 'account/updated') {
        const type = MODE_KINDS[p.authMode];
        st.authMode = typeof p.authMode === 'string' ? p.authMode : null;
        if (type) st.account = { ...(st.account && st.account.type === type ? st.account : {}), type, planType: p.planType || (st.account || {}).planType };
        else if (p.authMode === null) Object.assign(st, { account: null, limits: null, byId: null, allowed: null, usage: null, resets: null, upsell: null, userId: null, accountId: null });
        if (type || p.authMode === null || p.authMode === 'personalAccessToken') st.read = true;
      }
      /* Another sign-in may have other limits. */
      for (const n of name ? [name] : [...states.keys()]) touch(n);
    }
    fire();
  }

  const sandbox = windowsSandbox.create(api);

  return {
    engine: {
      ...sandbox.engine,
      /* Returns at once: the last reading of the channel of conversation `sessionId`, or of the default channel when
         it is '' or not open here, and reads it when it is old. */
      accountInfo(sessionId = '') {
        const id = typeof sessionId === 'string' ? sessionId : '';
        const name = channelOf(id);
        const st = stateOf(name);
        const t = now();
        if (!st.loading && (!st.loadedAt || t - st.loadedAt >= RELOAD_MS || (st.dirty && t - st.loadedAt >= DIRTY_MS))) load(name);
        const part = partOf(id);
        asked = { id, key: JSON.stringify(part) };
        return part;
      },
      /*
       * For /status: a Promise of what Codex's own /status shows for conversation `sessionId` (statusOf()), read anew
       * when the last reading is DIRTY_MS old or a notification made it old. `o.model` is the model the box is for when
       * there is no conversation (the home page's); a conversation's own model is used otherwise. A conversation that
       * waits for its first message (its standsBy()) has no thread, so Codex is not asked for its sub-agents; the rate
       * limits are still its channel's. Where its usage is its model provider's, the provider's spend (spendOf()), read
       * anew as well, takes the place of the rate limits; without one there are no limits, as on Codex's /status.
       */
      async statusInfo(sessionId = '', o = {}) {
        const id = typeof sessionId === 'string' ? sessionId : '';
        const name = channelOf(id);
        const st = stateOf(name);
        if (st.loading) await st.loading;
        else if (!st.loadedAt || st.dirty || now() - st.loadedAt >= DIRTY_MS) await load(name);
        const c = convOf(id);
        const waits = waitsForFirst(c);
        let threadIds = [];
        if (c && !waits && typeof api.subAgentsOf === 'function') { try { threadIds = await api.subAgentsOf(c._server, id); } catch (_) { threadIds = []; } }
        const spend = await spendOf(id, { fresh: true }).catch(() => null);
        const own = c && !waits && typeof c._modelProvider === 'string' ? c._modelProvider : '';
        const providerUsage = usesProviderUsage(own, st.usageConfig);
        const model = c ? convInfo(c).model : String((o && typeof o.model === 'string' && o.model) || '').replace(/^codex\//, '');
        return statusOf({ state: st, sessionId: id, threadIds, usage: (id && tokens.get(id)) || null, channel: channelNames().length > 1 ? name : '', model, spend, providerUsage });
      },
      /* For the banner over the message box: a Promise of { channel, spend }, the provider's spend for the conversation
         `o` names (a conversation's id, or { sessionId?, fresh?, channelFresh? }) as spendOf() reads it: `fresh` reads
         the conversation's own spend anew, `channelFresh` (Check again) its channel's reading too. */
      async providerSpend(o = '') {
        const id = typeof o === 'string' ? o : o && typeof o.sessionId === 'string' ? o.sessionId : '';
        const asked = (k) => !!(o && typeof o === 'object' && o[k] === true);
        const spend = await spendOf(id, { fresh: asked('fresh') || asked('channelFresh'), channelFresh: asked('channelFresh') }).catch(() => null);
        return { channel: channelOf(id), spend };
      },
      /* A Promise of how the channel `o` names is signed in (signInOf()), read first when it never was; a change is told
         to onDidChangeAccountInfo's listeners. `o` is a conversation's id, or { sessionId?, channel? }. */
      async authState(o = '') {
        const name = nameOf(o);
        const st = stateOf(name);
        if (st.loading) await st.loading;
        else if (!st.read) await load(name);
        return signInOf(st, name);
      },
      /* Log out as Codex's page offers it (logOutOf()) for each of the window's channels, none of them read for it:
         [{ channel, read, offered, why }]. */
      logOutChannels() {
        const names = channelNames();
        const all = names.length ? names : [api.pick().name];
        return all.map((n) => logOutOf(states.get(n), n, { named: all.length > 1 }));
      },
      /* A Promise of Log out as Codex's page offers it (logOutOf()) for the channel `o` names, read first when it never
         was. `o` is a conversation's id, or { sessionId?, channel? }. */
      async logOutState(o = '') {
        const name = nameOf(o);
        const st = stateOf(name);
        if (st.loading) await st.loading;
        else if (!st.read) await load(name);
        return logOutOf(st, name, { named: channelNames().length > 1 });
      },
      /* A Promise of { channel, upsell }: the usage banner the ChatGPT backend gave with the channel's last reading
         (account/rateLimits/read's rateLimitUpsell, its keys as Codex gives them), or null; read first when it never
         was. A change is told to onDidChangeAccountInfo's listeners. */
      async rateLimitUpsell(o = '') {
        const name = nameOf(o);
        const st = stateOf(name);
        if (st.loading) await st.loading;
        else if (!st.loadedAt) await load(name);
        return { channel: name, upsell: upsellOf(st) };
      },
      /* The auth mode account/updated last named for channel `name`, for the parts that tell a personal access token. */
      _authModeOf(name) {
        const st = states.get(typeof name === 'string' && name ? name : api.pick().name);
        return st ? st.authMode : null;
      },
      /* The part once the channel has been read at least once, for the information box, which should not say Reading;
         it waits SETTLE_MS at most. */
      async _accountSettled(sessionId = '') {
        const id = typeof sessionId === 'string' ? sessionId : '';
        const st = stateOf(channelOf(id));
        const reading = st.loading || (!st.read && !st.failed ? load(channelOf(id)) : null);
        if (reading) {
          let timer = null;
          await Promise.race([reading, new Promise((r) => { timer = setTimeout(r, Number.isFinite(ctx.accountSettleMs) ? ctx.accountSettleMs : SETTLE_MS); })]);
          clearTimeout(timer);
        }
        return partOf(id);
      },
      /* A Promise of what Codex's Usage & billing settings show of the account (usageOf()), read anew with the reset
         credits' details. `o` is a conversation's id, or { sessionId?, channel? }. */
      async usageAndBilling(o = '') {
        const name = nameOf(o);
        await load(name, { detail: true });
        return usageOf({ state: stateOf(name), channel: name, today: new Date(now()).toISOString().slice(0, 10) });
      },
      /*
       * Redeems a usage reset: `o` is { sessionId?, channel?, creditId?, idempotencyKey? }, creditId one of
       * usageAndBilling()'s resets (Codex picks the next one without it) and idempotencyKey the same for a retry of one
       * attempt. A Promise of { outcome }: 'reset', 'nothingToReset', 'noCredit' or 'alreadyRedeemed'. The account is
       * read again afterwards. For a caller holding the user's yes.
       */
      async useLimitReset(o = {}) {
        const name = nameOf(o);
        const s = await api.server(name);
        const creditId = o && typeof o.creditId === 'string' && o.creditId ? o.creditId : '';
        const key = o && typeof o.idempotencyKey === 'string' && o.idempotencyKey ? o.idempotencyKey : attemptKey();
        const r = await s.request('account/rateLimitResetCredit/consume', { idempotencyKey: key, ...(creditId ? { creditId } : {}) });
        await load(name, { detail: true });
        return { outcome: String((r && r.outcome) || 'unknown') };
      },
      /* What a turn stopped at the usage limit is worded from (usage-limit.js): channel `name`'s plan, who reached a
         workspace's limit, and its windows while the reading says the limit is reached; null before a reading. */
      _usageLimitHint(name) {
        const st = states.get(typeof name === 'string' && name ? name : api.pick().name);
        if (!st || !st.read) return null;
        const l = st.limits || {};
        const a = st.account && st.account.type === 'chatgpt' ? st.account : null;
        const windows = [l.primary, l.secondary].filter((w) => w && Number.isFinite(Number(w.usedPercent)));
        const reached = st.allowed === false || !!l.rateLimitReachedType || windows.some((w) => Number(w.usedPercent) >= 100);
        return { planType: (a && a.planType) || l.planType || null, reachedType: l.rateLimitReachedType || null,
          windows: reached ? windows.map((w) => ({ usedPercent: Number(w.usedPercent), resetsAt: Number(w.resetsAt) || 0 })) : [] };
      },
      /* Codex was signed in or out outside its app-server, as by Codex's login in a terminal: the app-server gives the
         new account to the next account/read but sends no account/updated for it. Every channel read before is read
         again: at once when its app-server runs (after the reading under way, if one is), else by the next that asks.
         A change is told to onDidChangeAccountInfo's listeners. */
      accountChanged() {
        for (const name of [...states.keys()]) {
          if (!isLive(name)) { states.delete(name); continue; }
          const under = stateOf(name).loading;
          (under ? under.catch(() => {}).then(() => load(name)) : load(name)).catch(() => {});
        }
        fire();
        return true;
      },
      onDidChangeAccountInfo(fn) {
        if (typeof fn !== 'function') return { dispose() {} };
        listeners.add(fn);
        return { dispose: () => { listeners.delete(fn); } };
      },
    },
    conversation: sandbox.conversation,
    onNotification(method, p, channel) {
      onNotification(method, p, channel);
      sandbox.onNotification(method, p, channel);
    },
    /* The window's channels changed, and `names` start Codex otherwise now or are gone (index.js channelsChanged): their
       readings came from an app-server started as they were, which may have been signed in to another account, and the
       next accountInfo() reads them from the one they start now. The part may have changed as well, with a Channel row
       for two channels or more, and its listeners are told. */
    channelsChanged(names = []) {
      for (const name of names) states.delete(name);
      spendsOld();
      fire();
    },
    dispose() { listeners.clear(); sandbox.dispose(); },
  };
}

module.exports = { create, viewOf, statusOf, usageOf, signInOf, logOutOf, alertOf, limitLabel, limitKey, providerOf, windowName, planName, mergeLimits,
  usageConfigOf, usesProviderUsage, providerSpendOf, spendThreshold, usd, NOT_KNOWN, RELOAD_MS, DIRTY_MS, PLANS_URL, SPEND_THRESHOLDS };
