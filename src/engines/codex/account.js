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
 * Between readings, account/rateLimits/updated is merged into the last reading; one that leaves out a window the
 * reading had, account/updated, account/login/completed and a finished account/gatewayOAuth/changed have the account
 * read again, at most once every DIRTY_MS. These notifications do not say which app-server sent them: with one running
 * they are its channel's, and with more they are merged into none and have every channel read again.
 *
 * A conversation's tokens are the totals of the last thread/tokenUsage/updated Codex sent for it, which it also sends
 * when a conversation is opened again.
 *
 * statusInfo(sessionId) is what Codex's /status shows (statusOf()): the conversation and its subagents, the context
 * left, and each rate-limit window with the share left and when it resets, read anew when the reading is old.
 *
 * Codex reads the rate limits and the account's tokens only for a ChatGPT sign-in: for an API key, Amazon Bedrock or
 * Google Cloud it answers that a Codex account is needed, and the part has no bars and no token rows of the account.
 * The part has the credit balance and the count of usage resets available as rows; prices are left out. Signing out
 * (account/updated with no auth mode) takes the account's limits, credits and tokens out at once, ahead of the reading
 * it asks for.
 *
 * usageAndBilling(o) is what Codex's Usage & billing settings show of the account (usageOf()), read anew with the reset
 * credits' details; useLimitReset(o) redeems one of those resets with account/rateLimitResetCredit/consume, which spends
 * something of the user's, so a caller holds the user's yes first. Codex's own page reads more of the same settings from
 * the ChatGPT backend directly (the usage charts, connected app limits, auto-reload, the reset history), which the
 * app-server does not give and which are left out here.
 *
 * api (src/engines/codex/features.js) is read for ctx (its channels(), and now() for the checks), log, server, open,
 * ownServers and pick.
 */

const crypto = require('crypto');

const RELOAD_MS = 60e3;
/* The least time between a reading and the next one a notification asks for. */
const DIRTY_MS = 10e3;
/* How long the information box waits for a channel's first reading before it shows what there is. */
const SETTLE_MS = 3000;
/* The conversations whose token usage is kept: those of this window's app-servers, the newest last. */
const USAGE_KEEP = 200;
const SIGN_IN = Object.freeze({ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: [] });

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
function spanOf(mins) {
  const m = Number(mins);
  if (!Number.isFinite(m) || m <= 0) return '';
  if (m % 1440 === 0) return m === 1440 ? 'a day' : `${m / 1440} days`;
  if (m % 60 === 0) return m === 60 ? 'an hour' : `${m / 60} hours`;
  return `${m} minutes`;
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

/* `channel` is named when there is more than one, so that Sign In opens that channel's program without asking which. */
function signInRows(st, links, channel = '') {
  if (!st.read) return [st.failed ? { label: 'Codex', value: 'Not available', tooltip: String(st.failed).slice(0, 300) } : { label: 'Sign-in', value: 'Reading' }];
  const a = st.account;
  if (!a) {
    if (!st.requiresOpenaiAuth) {
      return [st.provider ? { label: 'Account', value: providerLine(st.provider), tooltip: `The model provider in config.toml (${st.provider.id}), which takes no OpenAI sign-in` }
        : { label: 'Sign-in', value: 'Not needed', tooltip: 'Codex\'s model provider takes no OpenAI sign-in' }];
    }
    links.push({ ...SIGN_IN, arguments: ['codex', ...(channel ? [channel] : [])] });
    return [{ label: 'Sign-in', value: 'Not signed in' }];
  }
  if (a.type === 'chatgpt') {
    const rows = [a.email ? { label: 'Email', value: String(a.email) } : { label: 'Sign-in', value: 'ChatGPT' }];
    const plan = planName(a.planType);
    if (plan) rows.push({ label: 'Plan', value: plan });
    if (a.workspaceName) rows.push({ label: 'Workspace', value: String(a.workspaceName) });
    return rows;
  }
  const kind = ACCOUNT_KINDS[a.type] || 'Signed in';
  const region = st.provider && st.provider.region && a.type !== 'apiKey' ? ` · ${st.provider.region}` : '';
  return [{ label: 'Sign-in', value: `${kind}${region}` }];
}

function barsOf(st) {
  const bars = [];
  const limits = st.limits || {};
  const add = (w, prefix) => {
    if (!hasWindow(w)) return;
    const used = percent(w.usedPercent);
    const span = spanOf(w.windowDurationMins);
    bars.push({ label: prefix ? `${prefix} ${windowName(w.windowDurationMins)}` : windowName(w.windowDurationMins), percent: used, resetsAt: resetMs(w.resetsAt),
      tooltip: `${prefix ? `${prefix}: ` : ''}${used}% of the limit${span ? ` for ${span}` : ''} used` });
  };
  add(limits.primary);
  add(limits.secondary);
  const mainId = limits.limitId || 'codex';
  for (const [id, snap] of Object.entries(st.byId || {})) {
    if (id === mainId || !snap) continue;
    const name = String(snap.limitName || id);
    add(snap.primary, name);
    add(snap.secondary, name);
  }
  const cap = limits.individualLimit;
  if (cap && cap.limit !== 'unlimited' && Number.isFinite(num(cap.remainingPercent))) {
    bars.push({ label: 'Spend cap', percent: percent(100 - num(cap.remainingPercent)), resetsAt: resetMs(cap.resetsAt),
      tooltip: `${cap.used} of ${cap.limit} ${cap.unit === 'usd' ? 'USD' : 'credits'} used` });
  }
  return bars.slice(0, 4);
}

function limitRows(st) {
  const rows = [];
  const limits = st.limits || {};
  const reached = REACHED[limits.rateLimitReachedType] || (st.allowed === false ? 'Reached' : '');
  if (reached) rows.push({ label: 'Limit', value: reached, tooltip: 'Codex does not run turns on the included usage until the limit resets' });
  if (limits.spendControlReached === true) rows.push({ label: 'Spend cap', value: 'Reached' });
  const credits = limits.credits;
  if (credits && credits.unlimited === true) rows.push({ label: 'Credits', value: 'Unlimited' });
  else if (credits && credits.hasCredits === true && typeof credits.balance === 'string' && credits.balance) {
    rows.push({ label: 'Credits', value: credits.balance, tooltip: 'The credits Codex uses once the included usage is used up' });
  }
  const resets = st.resets && Number.isFinite(num(st.resets.availableCount)) ? num(st.resets.availableCount) : 0;
  if (resets > 0) rows.push({ label: 'Usage resets', value: `${resets} available`, tooltip: 'Each restores the 5-hour limit, the weekly limit or both' });
  return rows;
}

/* `today` is the day of Codex's daily buckets to show, as YYYY-MM-DD. */
function tokenRows(st, today) {
  const rows = [];
  const usage = st.usage || {};
  const days = Array.isArray(usage.dailyUsageBuckets) ? usage.dailyUsageBuckets : [];
  /* A startDate may carry a time of day. */
  const bucket = today ? days.find((d) => d && String(d.startDate || '').slice(0, 10) === today) : null;
  if (bucket && Number.isFinite(num(bucket.tokens))) rows.push({ label: 'Tokens today', value: count(num(bucket.tokens)), tooltip: `${exact(num(bucket.tokens))} tokens Codex counted for the account on ${today}` });
  const total = num(usage.summary && usage.summary.lifetimeTokens);
  if (Number.isFinite(total) && total > 0) rows.push({ label: 'Tokens in all', value: count(total), tooltip: `${exact(total)} tokens Codex counted for the account` });
  return rows;
}

/* The conversation's rows: `conv` is { title, model, effort } of the open conversation or null, `usage` its last token
   usage { total, last, window } or null. */
function conversationOf(conv, usage) {
  if (!conv && !usage) return undefined;
  const rows = [];
  if (conv && conv.model) rows.push({ label: 'Model', value: conv.effort ? `${conv.model} · ${conv.effort}` : conv.model });
  const t = usage && usage.total;
  if (t) {
    const n = (k) => (Number.isFinite(num(t[k])) ? num(t[k]) : 0);
    rows.push({ label: 'Tokens', value: `${count(n('inputTokens'))} in · ${count(n('outputTokens'))} out`,
      tooltip: `Cached input ${count(n('cachedInputTokens'))}, cache write ${count(n('cacheWriteInputTokens'))}, reasoning ${count(n('reasoningOutputTokens'))}; ${exact(n('totalTokens'))} in all` });
    const used = num(usage.last && usage.last.inputTokens);
    if (Number.isFinite(used)) {
      const share = usage.window > 0 ? used / usage.window * 100 : NaN;
      rows.push(Number.isFinite(share)
        ? { label: 'Context', value: `${share > 0 && share < 1 ? '<1' : Math.round(share)}% of ${count(usage.window)}`, tooltip: `${exact(used)} of the ${exact(usage.window)} tokens of the model's context window, as of its last call` }
        : { label: 'Context', value: count(used), tooltip: 'The tokens in the model\'s context as of its last call' });
    }
  } else rows.push({ label: 'Tokens', value: 'None yet' });
  return { title: (conv && conv.title) || 'New conversation', rows };
}

/*
 * The part, from one channel's reading: { rows, bars, links, conversation? } as docs/protocol.md has it. `state` is
 * { read, failed, account, requiresOpenaiAuth, limits, byId, allowed, usage }: limits the rate-limit snapshot, byId
 * the other limits' snapshots by limit id, allowed Codex's ordinaryUsageAllowed. `channel` names it when there is
 * more than one, `conv` and `usage` are the conversation in front's (conversationOf()), and `today` the day of the
 * token rows.
 */
function viewOf({ state, channel = '', conv = null, usage = null, today = '' } = {}) {
  const st = state || {};
  const links = [];
  const rows = [];
  if (channel) rows.push({ label: 'Channel', value: channel });
  rows.push(...signInRows(st, links, channel));
  if (st.read) rows.push(...limitRows(st), ...tokenRows(st, today));
  const conversation = conversationOf(conv, usage);
  return { rows: rows.slice(0, 12), bars: st.read ? barsOf(st) : [], links: links.slice(0, 3), ...(conversation ? { conversation } : {}) };
}

/* What a rate-limit window is called in Codex's /status: "5 hour limit", "Weekly limit", else "<length> usage limit". */
function limitLabel(mins) {
  const m = Number(mins);
  if (mins === null || mins === undefined || !Number.isFinite(m) || m <= 0) return 'Rate limit';
  if (Math.abs(m - 300) <= Math.max(1, 300 * 0.05)) return '5 hour limit';
  if (Math.abs(m - 10080) <= 1) return 'Weekly limit';
  const [n, unit] = m % 1440 === 0 ? [m / 1440, 'day'] : m % 60 === 0 ? [m / 60, 'hour'] : [m, 'minute'];
  return `${new Intl.NumberFormat('en-US', { style: 'unit', unit }).format(n)} usage limit`;
}

/*
 * What Codex's /status shows, from one channel's reading `state` (viewOf()): { sessionId, threadIds, channel, context,
 * limits, reached, spendCapReached, why }. `threadIds` are the conversation's subagents, `context` { used, window,
 * percentLeft } as of its last call or null, and `limits` each window of each limit, the main one first:
 * { limitId, limitName, section, windowMins, label, usedPercent, remainingPercent, resetsAt }, `section` the heading
 * Codex puts over another limit's windows ("<name> limit:") and resetsAt in epoch milliseconds, 0 when Codex gives none.
 * `why` says why there are no limits ('' when there are).
 */
function statusOf({ state, sessionId = '', threadIds = [], usage = null, channel = '' } = {}) {
  const st = state || {};
  const limits = [];
  const add = (w, limitId, limitName) => {
    if (!hasWindow(w)) return;
    const used = percent(w.usedPercent);
    const mins = num(w.windowDurationMins);
    limits.push({ limitId, limitName: limitName || null, section: limitName ? `${String(limitName).replace(/_/g, '-')} limit:` : '',
      windowMins: Number.isFinite(mins) && mins > 0 ? mins : null, label: limitLabel(w.windowDurationMins), usedPercent: used, remainingPercent: 100 - used,
      resetsAt: resetMs(w.resetsAt) });
  };
  const main = st.limits || {};
  const mainId = main.limitId || 'codex';
  add(main.primary, mainId, null);
  add(main.secondary, mainId, null);
  for (const [lid, snap] of Object.entries(st.byId || {})) {
    if (lid === mainId || !snap) continue;
    add(snap.primary, lid, snap.limitName || lid);
    add(snap.secondary, lid, snap.limitName || lid);
  }
  let context = null;
  const used = num(usage && usage.last && usage.last.inputTokens);
  if (usage && usage.window > 0 && Number.isFinite(used)) context = { used, window: usage.window, percentLeft: Math.max(0, 100 - Math.round(used / usage.window * 100)) };
  const a = st.account;
  const why = limits.length ? ''
    : !st.read ? (st.failed ? `Codex could not be asked: ${String(st.failed).slice(0, 200)}` : 'Codex has not been read yet')
      : !a || a.type !== 'chatgpt' ? 'Codex reads rate limits only for a ChatGPT sign-in' : 'Codex reported no rate limits';
  return { sessionId, threadIds: (Array.isArray(threadIds) ? threadIds : []).filter((t) => t && t !== sessionId), channel, context, limits,
    reached: REACHED[main.rateLimitReachedType] || (st.allowed === false ? 'Reached' : ''), spendCapReached: main.spendControlReached === true, why };
}

const ms = (sec) => (Number.isFinite(num(sec)) && num(sec) > 0 ? num(sec) * 1000 : null);
const textOr = (v) => (typeof v === 'string' ? v : null);

/*
 * What Codex's Usage & billing settings show of the account, from one channel's reading `state` (viewOf()):
 * { channel, signIn, limits, reached, spendCapReached, usageAllowed, spendCap, credits, resets, tokens, links, why }.
 *   signIn      { kind, email, plan, planName, workspace, required }: kind the account's type ('' signed out), plan its
 *               plan type, required whether Codex needs an OpenAI sign-in
 *   limits      statusOf()'s windows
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
    limits: status.limits,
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
    if (!states.has(name)) states.set(name, { read: false, failed: '', account: null, requiresOpenaiAuth: false, limits: null, byId: null, allowed: null, usage: null, resets: null, provider: null, loadedAt: 0, loading: null, dirty: false });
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

  function fire() {
    if (!asked) return;
    const key = JSON.stringify(partOf(asked.id));
    if (key === asked.key) return;
    asked.key = key;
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
      /* A background read keeps the details an earlier detailed one gave, while the count stays the same. */
      const resets = r && r.rateLimitResetCredits && typeof r.rateLimitResetCredits === 'object' ? r.rateLimitResetCredits : null;
      st.resets = resets && !Array.isArray(resets.credits) && st.resets && Array.isArray(st.resets.credits) && st.resets.availableCount === resets.availableCount
        ? st.resets : resets;
      if (l.error) sayOnce(`${name}:limits`, `channel ${name}: account/rateLimits/read: ${l.error.message}`);
      st.usage = u.result || null;
      if (u.error) sayOnce(`${name}:usage`, `channel ${name}: account/usage/read: ${u.error.message}`);
      /* The provider is kept from the last reading that had it. */
      if (c.result) st.provider = providerOf(c.result.config);
    })().catch((e) => log(`channel ${name}: ${e.message}`)).finally(() => {
      if (st.loading === reading) st.loading = null;
      fire();
    });
    st.loading = reading;
    return reading;
  }

  /* Channel `name`'s reading is old: read again now when its app-server runs and it was read DIRTY_MS ago or more, else
     by the next accountInfo() once it was. */
  function touch(name) {
    const st = stateOf(name);
    st.dirty = true;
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
    if (method === 'thread/deleted') { tokens.delete(String((p && p.threadId) || '')); return; }
    if (!ACCOUNT_NOTES.has(method) || !p) return;
    if (method === 'account/gatewayOAuth/changed' && p.status !== 'succeeded' && p.status !== 'failed') return;
    const running = live();
    const name = channel && running.some((r) => r.name === channel) ? channel : running.length === 1 ? running[0].name : '';
    const st = name ? stateOf(name) : null;
    if (method === 'account/rateLimits/updated') {
      if (!p.rateLimits || typeof p.rateLimits !== 'object') return;
      if (st) {
        if (heardLimits(st, p.rateLimits)) touch(name);
      } else for (const n of [...states.keys()]) touch(n);
    } else {
      if (st && method === 'account/updated') {
        const type = MODE_KINDS[p.authMode];
        if (type) st.account = { ...(st.account && st.account.type === type ? st.account : {}), type, planType: p.planType || (st.account || {}).planType };
        else if (p.authMode === null) Object.assign(st, { account: null, limits: null, byId: null, allowed: null, usage: null, resets: null });
        if (type || p.authMode === null) st.read = true;
      }
      /* Another sign-in may have other limits. */
      for (const n of name ? [name] : [...states.keys()]) touch(n);
    }
    fire();
  }

  return {
    engine: {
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
       * when the last reading is DIRTY_MS old or a notification made it old.
       */
      async statusInfo(sessionId = '') {
        const id = typeof sessionId === 'string' ? sessionId : '';
        const name = channelOf(id);
        const st = stateOf(name);
        if (st.loading) await st.loading;
        else if (!st.loadedAt || st.dirty || now() - st.loadedAt >= DIRTY_MS) await load(name);
        const c = convOf(id);
        let threadIds = [];
        if (c && typeof api.subAgentsOf === 'function') { try { threadIds = await api.subAgentsOf(c._server, id); } catch (_) { threadIds = []; } }
        return statusOf({ state: st, sessionId: id, threadIds, usage: (id && tokens.get(id)) || null, channel: channelNames().length > 1 ? name : '' });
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
      onDidChangeAccountInfo(fn) {
        if (typeof fn !== 'function') return { dispose() {} };
        listeners.add(fn);
        return { dispose: () => { listeners.delete(fn); } };
      },
    },
    onNotification,
    dispose() { listeners.clear(); },
  };
}

module.exports = { create, viewOf, statusOf, usageOf, limitLabel, providerOf, windowName, planName, mergeLimits, RELOAD_MS, DIRTY_MS, PLANS_URL };
