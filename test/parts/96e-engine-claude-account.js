// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's Account & usage (src/engines/claude/account.js): the Sign-in row, read from the program's
 * answer to initialize or from the variables and files the program reads, in its order; the conversation's figures from
 * the program's get_usage answer, its turns' usage events or its transcript's cost-state record; and the change events.
 * The account, get_usage and cost-state shapes are those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

const ID = '3f1c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b';
const ID2 = '7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const DEFAULT = [{ name: 'Claude Code', program: '', args: [], env: {} }];

/* A Conversation as account.js reads it: events through on(), programInfo(), running(), channel(), and usage() when
   `usage` is given. */
function fakeConv({ id = ID, cwd = '', channel = 'Claude Code', title = 'Retry delay', usage = null } = {}) {
  const listeners = new Set();
  const c = {
    id, cwd, title, info: null, alive: false, ch: channel, listeners, usageCalls: 0, pending: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const l of [...listeners]) l(ev); },
    programInfo() { return c.info; },
    running() { return c.alive; },
    channel() { return c.ch; },
  };
  if (usage === 'manual') {
    /* Each call waits until the check settles it: c.pending[i](answer). */
    c.usage = () => { c.usageCalls++; return new Promise((resolve) => c.pending.push(resolve)); };
  } else if (usage) c.usage = () => { c.usageCalls++; return Promise.resolve(usage()); };
  return c;
}

const session = (cost, api, wall, added, removed, models = {}) => ({ session: { total_cost_usd: cost, total_api_duration_ms: api, total_duration_ms: wall,
  total_lines_added: added, total_lines_removed: removed, model_usage: models }, subscription_type: null, rate_limits_available: false, rate_limits: null, behaviors: null });
const programInfo = (account, pid = 4321) => ({ account, pid, claude_code_version: '2.1.346', models: [] });
const tick = () => new Promise((r) => setImmediate(r));
const labels = (rows) => (rows || []).map((r) => `${r.label}: ${r.value}`);

async function formatPart({ eq }) {
  const a = require('../../src/engines/claude/account');
  eq([a.cost(0), a.cost(0.004), a.cost(0.0408), a.cost(12.3)], ['$0.00', '<$0.01', '$0.04', '$12.30'], 'account: costs are written as Claude Code writes them');
  eq([a.duration(28), a.duration(1234), a.duration(45000), a.duration(130000), a.duration(3780000)], ['0s', '1.2s', '45s', '2m 10s', '1h 3m'],
    'account: durations are written in seconds, minutes and hours');
}

async function methodPart({ eq }) {
  const { methodOf, methodOfAccount } = require('../../src/engines/claude/account');
  const of = (vars, more = {}) => { const m = methodOf({ layers: [{ from: 'A', vars }], ...more }); return [m.method, m.source]; };
  eq(of({ CLAUDE_CODE_USE_BEDROCK: '1', ANTHROPIC_API_KEY: 'k' }), ['bedrock', 'CLAUDE_CODE_USE_BEDROCK in A'], 'sign-in: Bedrock comes before an API key');
  eq(of({ CLAUDE_CODE_USE_VERTEX: 'true', CLAUDE_CODE_USE_FOUNDRY: '1' }), ['vertex', 'CLAUDE_CODE_USE_VERTEX in A'], 'sign-in: Vertex AI comes before Foundry');
  eq(of({ CLAUDE_CODE_USE_FOUNDRY: 'yes' }), ['foundry', 'CLAUDE_CODE_USE_FOUNDRY in A'], 'sign-in: Foundry');
  eq(of({ CLAUDE_CODE_USE_BEDROCK: '0', ANTHROPIC_API_KEY: 'k' }), ['apiKey', 'ANTHROPIC_API_KEY in A'], 'sign-in: CLAUDE_CODE_USE_BEDROCK=0 is not Bedrock');
  eq(of({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't' }), ['apiKey', 'ANTHROPIC_API_KEY in A'], 'sign-in: an API key comes before an auth token');
  eq(of({ ANTHROPIC_AUTH_TOKEN: 't', CLAUDE_CODE_OAUTH_TOKEN: 'o' }), ['authToken', 'ANTHROPIC_AUTH_TOKEN in A'], 'sign-in: an auth token comes before a claude.ai token');
  eq(of({ CLAUDE_CODE_OAUTH_TOKEN: 'o' }), ['claudeAi', 'CLAUDE_CODE_OAUTH_TOKEN in A'], 'sign-in: CLAUDE_CODE_OAUTH_TOKEN is a claude.ai account');
  eq(of({ ANTHROPIC_AUTH_TOKEN: 't' }, { helper: { from: 'S' } }), ['apiKey', 'the apiKeyHelper in S'], 'sign-in: an apiKeyHelper comes before an auth token');
  eq(of({ ANTHROPIC_AUTH_TOKEN: 't' }, { config: { primaryApiKey: 'p' }, configFile: 'C' }), ['apiKey', 'the key C keeps from signing in with a Console account'],
    'sign-in: the key kept from a Console sign-in comes before an auth token');
  eq(of({}, { config: { oauthAccount: { accountUuid: 'x' } }, configFile: 'C' }), ['claudeAi', 'the claude.ai account C keeps'], 'sign-in: the claude.ai account kept in .claude.json');
  eq(of({}), ['none', ''], 'sign-in: nothing found is Not signed in');
  const layered = methodOf({ layers: [{ from: 'A', vars: { ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't' } }, { from: 'B', vars: { ANTHROPIC_API_KEY: '' } }] });
  eq([layered.method, layered.source], ['authToken', 'ANTHROPIC_AUTH_TOKEN in A'], 'sign-in: a later layer that empties a variable takes it away');

  const acc = (a) => { const m = methodOfAccount(a); return m && [m.method, m.label, m.source, m.plan]; };
  eq(acc({ tokenSource: 'none', apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }), ['apiKey', 'API key', 'ANTHROPIC_API_KEY', ''], 'program account: an API key');
  eq(acc({ tokenSource: 'none', apiProvider: 'firstParty' }), ['none', 'Not signed in', '', ''], 'program account: none');
  eq(acc({ tokenSource: 'ANTHROPIC_AUTH_TOKEN', apiProvider: 'firstParty' }), ['authToken', 'Auth token', 'ANTHROPIC_AUTH_TOKEN', ''], 'program account: an auth token');
  eq(acc({ tokenSource: 'ANTHROPIC_AUTH_TOKEN', apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }), ['apiKey', 'API key', 'ANTHROPIC_API_KEY', ''],
    'program account: a key and a token is the key');
  eq(acc({ tokenSource: 'CLAUDE_CODE_OAUTH_TOKEN', apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }), ['apiKey', 'API key', 'ANTHROPIC_API_KEY', ''],
    'program account: a key and a claude.ai token is the key, which is all the program sends');
  eq(acc({ tokenSource: 'apiKeyHelper', apiKeySource: 'apiKeyHelper', apiProvider: 'firstParty' }), ['apiKey', 'API key', 'apiKeyHelper', ''], 'program account: an apiKeyHelper');
  eq(acc({ tokenSource: 'CLAUDE_CODE_OAUTH_TOKEN', apiProvider: 'firstParty' }), ['claudeAi', 'claude.ai', 'CLAUDE_CODE_OAUTH_TOKEN', ''], 'program account: a claude.ai token');
  eq(acc({ tokenSource: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' }), ['claudeAi', 'claude.ai', 'claude.ai', 'max'], 'program account: a claude.ai subscription');
  eq([acc({ apiProvider: 'bedrock' }), acc({ apiProvider: 'vertex' }), acc({ apiProvider: 'foundry' })].map((m) => m[1]),
    ['Amazon Bedrock', 'Google Vertex AI', 'Microsoft Foundry'], 'program account: the three cloud providers');
  eq(acc(undefined), null, 'program account: an answer without one gives none');
}

async function filesPart({ eq, ok, bad, tmp }) {
  const { signInFromFiles } = require('../../src/engines/claude/account');
  const write = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof v === 'string' ? v : JSON.stringify(v)); };
  const home = tmp('home');
  const read = (o) => signInFromFiles({ env: {}, home, managed: '', ...o });

  const cfg = tmp('cfg');
  write(path.join(cfg, 'settings.json'), { env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' } });
  const ch = { name: 'Work', program: '', env: { CLAUDE_CONFIG_DIR: cfg } };
  let r = read({ channel: ch });
  eq([r.label, r.value, r.tooltip], ['Sign-in', 'Amazon Bedrock', `Read from CLAUDE_CODE_USE_BEDROCK in ${path.join(cfg, 'settings.json')}.`],
    'sign-in from files: the env of settings.json in the channel\'s CLAUDE_CONFIG_DIR');

  const proj = tmp('proj');
  write(path.join(proj, '.claude', 'settings.local.json'), { env: { CLAUDE_CODE_USE_BEDROCK: '0', ANTHROPIC_API_KEY: 'k' } });
  r = read({ channel: ch, cwd: proj });
  eq([r.value, r.tooltip], ['API key', `Read from ANTHROPIC_API_KEY in ${path.join(proj, '.claude', 'settings.local.json')}.`],
    'sign-in from files: the local settings of the conversation\'s folder outrank the user\'s');

  const managed = path.join(tmp('managed'), 'managed-settings.json');
  write(managed, { env: { CLAUDE_CODE_USE_FOUNDRY: '1' } });
  r = read({ channel: ch, cwd: proj, managed });
  eq(r.value, 'Microsoft Foundry', 'sign-in from files: the managed settings outrank the others');

  r = read({ env: { CLAUDE_CODE_USE_VERTEX: '1' }, channel: { name: 'Personal', program: '', env: { ANTHROPIC_API_KEY: 'k' } } });
  eq([r.value, r.tooltip], ['Google Vertex AI', 'Read from CLAUDE_CODE_USE_VERTEX in the environment VS Code runs in.'],
    'sign-in from files: the provider variables of VS Code\'s environment come first');
  r = read({ channel: { name: 'Personal', program: '', env: { ANTHROPIC_API_KEY: 'k' } } });
  eq(r.tooltip, 'Read from ANTHROPIC_API_KEY in the Personal channel.', 'sign-in from files: a channel\'s variable is named by its channel');

  const helperDir = tmp('helper');
  write(path.join(helperDir, 'settings.json'), { apiKeyHelper: '~/bin/key.sh' });
  r = read({ channel: { name: 'H', program: '', env: { CLAUDE_CONFIG_DIR: helperDir } } });
  eq([r.value, r.tooltip], ['API key', `Read from the apiKeyHelper in ${path.join(helperDir, 'settings.json')}.`], 'sign-in from files: an apiKeyHelper in the settings');

  const oauthDir = tmp('oauth');
  write(path.join(oauthDir, '.claude.json'), { numStartups: 3, oauthAccount: { accountUuid: '00000000-0000-4000-8000-000000000001' } });
  r = read({ channel: { name: 'O', program: '', env: { CLAUDE_CONFIG_DIR: oauthDir } } });
  eq([r.value, r.tooltip], ['claude.ai', `Read from the claude.ai account ${path.join(oauthDir, '.claude.json')} keeps.`],
    'sign-in from files: the claude.ai account in .claude.json of CLAUDE_CONFIG_DIR');
  write(path.join(home, '.claude.json'), { primaryApiKey: 'sk-kept' });
  r = read({ channel: DEFAULT[0] });
  eq([r.value, r.tooltip], ['API key', `Read from the key ${path.join(home, '.claude.json')} keeps from signing in with a Console account.`],
    'sign-in from files: the key kept in ~/.claude.json');
  fs.unlinkSync(path.join(home, '.claude.json'));

  r = read({ channel: { name: 'Acme', program: '/opt/acme/bin/claude-wrap', env: {} } });
  eq([r.value, r.tooltip], ['Set by the process wrapper', 'The Acme channel starts Claude Code through /opt/acme/bin/claude-wrap, which decides how it signs in.'],
    'sign-in from files: nothing found and a program of the channel\'s own is that program\'s choice');
  r = read({ channel: { name: 'Plain', program: '/usr/local/bin/claude', env: {} } });
  eq(r.value, 'Not signed in', 'sign-in from files: a channel naming the claude program itself is no wrapper');
  r = read({ channel: { name: 'Acme', program: '/opt/acme/bin/claude-wrap', env: { CLAUDE_CODE_USE_BEDROCK: '1' } } });
  if (r.value === 'Amazon Bedrock' && /through \/opt\/acme\/bin\/claude-wrap, which can change this/.test(r.tooltip)) ok('sign-in from files: what was found, with a word on the wrapper');
  else bad(`sign-in from files: a wrapper with Bedrock set: ${JSON.stringify(r)}`);
}

async function figuresPart({ eq, ok, bad, tmp }) {
  const { createAccount, NOT_YET, NO_CONVERSATION } = require('../../src/engines/claude/account');
  const home = tmp('fig-home');
  const make = (o = {}) => createAccount({ channels: () => DEFAULT, env: { ANTHROPIC_API_KEY: 'k' }, home, managed: '', transcriptOf: () => '', ...o });

  let a = make();
  let fired = 0;
  a.onDidChangeAccountInfo(() => { fired++; });
  let info = a.accountInfo('');
  if (info && typeof info.then !== 'function') ok('figures: accountInfo answers at once'); else bad('figures: accountInfo returned a Promise');
  eq(info, { rows: [{ label: 'Sign-in', value: 'API key', tooltip: 'Read from ANTHROPIC_API_KEY in the environment VS Code runs in.' },
    { label: 'This window', value: 'No conversation running', tooltip: NO_CONVERSATION }], bars: [], links: [] }, 'figures: no conversation in front');
  eq(labels(a.accountInfo(ID).rows), ['Sign-in: API key', 'This window: No conversation running'], 'figures: a conversation the engine has not open is not running here');

  const c = fakeConv({ usage: 'manual' });
  a.track(c);
  eq(fired, 1, 'figures: tracking a conversation fires a change');
  eq(a.accountInfo(ID).rows[1], { label: 'This conversation', value: 'No figures yet', tooltip: NOT_YET }, 'figures: an open conversation with none yet');
  eq(c.usageCalls, 0, 'figures: get_usage is not asked before the program has answered initialize');

  c.info = programInfo({ tokenSource: 'none', apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' });
  c.alive = true;
  c.emit({ type: 'options', options: [] });
  eq(c.usageCalls, 1, 'figures: the answer to initialize asks get_usage once');
  c.pending[0](session(0, 0, 160, 0, 0));
  await tick();
  eq(labels(a.accountInfo(ID).rows), ['Sign-in: API key', 'This conversation: No figures yet'], 'figures: a process that has not called the model has no figures yet');
  eq(a.accountInfo(ID).rows[0].tooltip, 'Reported by this conversation\'s Claude Code process (pid 4321, version 2.1.346): ANTHROPIC_API_KEY.',
    'figures: the Sign-in row of a running conversation is what its process reported');

  c.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1 });
  c.emit({ type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 2 });
  eq(c.usageCalls, 3, 'figures: every turn\'s end asks get_usage again');
  const firedBefore = fired;
  c.pending[2](session(0.0408, 51, 316, 12, 3, { 'claude-opus-5-5': { costUSD: 0.0308 }, 'claude-haiku-4-5': { costUSD: 0.01 } }));
  await tick();
  c.pending[1](session(0.0136, 28, 239, 0, 0));
  await tick();
  info = a.accountInfo(ID);
  eq(info.conversation, { title: 'Retry delay', rows: [
    { label: 'Estimated cost', value: '$0.04', tooltip: 'claude-opus-5-5: $0.03\nclaude-haiku-4-5: $0.01' },
    { label: 'Total duration (API)', value: '0.1s' }, { label: 'Total duration (wall)', value: '0.3s' },
    { label: 'Total code changes', value: '12 lines added, 3 lines removed' }] }, 'figures: the newest get_usage answer, an earlier one coming late being dropped');
  eq(labels(info.rows), ['Sign-in: API key'], 'figures: the Sign-in row stays above the conversation');
  eq(fired - firedBefore, 1, 'figures: only an answer that changes the figures fires');

  c.emit({ type: 'title', title: 'Retry delay in sync.yml' });
  c.title = 'Retry delay in sync.yml';
  eq(a.accountInfo(ID).conversation.title, 'Retry delay in sync.yml', 'figures: the conversation\'s title as it stands');

  a.closed(ID);
  eq(labels(a.accountInfo(ID).rows), ['Sign-in: API key', 'This window: No conversation running'], 'figures: a conversation let go by its tab is not running here');
  c.emit({ type: 'turnEnd', turnId: 't3', reason: 'endTurn', at: 3 });
  a.track(c);
  eq(labels(a.accountInfo(ID).conversation.rows)[0], 'Estimated cost: $0.04', 'figures: reopened, it keeps the figures it had');
  a.forget(ID);
  eq(labels(a.accountInfo(ID).rows), ['Sign-in: API key', 'This window: No conversation running'], 'figures: a deleted conversation is forgotten');

  /* An answer that comes after the tab let the conversation go is dropped. */
  a = make();
  const late = fakeConv({ usage: 'manual' });
  a.track(late);
  late.info = programInfo({ tokenSource: 'none', apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' });
  late.emit({ type: 'options', options: [] });
  a.closed(ID);
  late.pending[0](session(0.5, 1000, 2000, 1, 1));
  await tick();
  a.track(late);
  eq(labels(a.accountInfo(ID).rows)[1], 'This conversation: No figures yet', 'figures: get_usage answered after the tab closed is not kept');

  /* Without usage(), the turns' usage events give the cost. */
  a = make();
  const plain = fakeConv();
  a.track(plain);
  plain.emit({ type: 'usage', input: 1200, output: 40, contextUsed: 41240, costUsd: 0.0136 });
  plain.emit({ type: 'usage', input: 10, output: 4, contextUsed: 100 });
  plain.emit({ type: 'usage', input: 2400, output: 80, contextUsed: 82480, costUsd: 0.0272 });
  eq(labels(a.accountInfo(ID).conversation.rows), ['Estimated cost: $0.04'], 'figures: without get_usage, the cost of the turns\' usage events');
  a.track(plain);
  plain.emit({ type: 'usage', input: 1, output: 1, contextUsed: 2, costUsd: 0.01 });
  eq(labels(a.accountInfo(ID).conversation.rows), ['Estimated cost: $0.05'], 'figures: tracking the same conversation again hears each event once');
  plain.listeners.clear();
  a.track(plain);
  plain.emit({ type: 'usage', input: 1, output: 1, contextUsed: 2, costUsd: 0.01 });
  eq(labels(a.accountInfo(ID).conversation.rows), ['Estimated cost: $0.06'], 'figures: tracking it again after it dropped its listeners hears it again');

  /* With a claude.ai account the cost is left out. */
  a = make();
  const sub = fakeConv({ usage: () => session(1.25, 61000, 125000, 4, 0) });
  a.track(sub);
  sub.info = programInfo({ tokenSource: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'pro' });
  sub.alive = true;
  sub.emit({ type: 'options', options: [] });
  await tick();
  info = a.accountInfo(ID);
  eq([info.rows[0].value, info.rows[0].tooltip], ['claude.ai', 'Reported by this conversation\'s Claude Code process (pid 4321, version 2.1.346): claude.ai. Plan: pro.'],
    'figures: a claude.ai account, with its plan');
  eq(labels(info.conversation.rows), ['Total duration (API): 1m 1s', 'Total duration (wall): 2m 5s', 'Total code changes: 4 lines added, 0 lines removed'],
    'figures: a claude.ai subscription has no estimated cost');

  /* More rows of the engine's own come after the figures. */
  a = make({ extraRows: (id) => (id === ID ? [{ label: 'Detached sessions', value: '2 · $0.30', tooltip: 'nightly: $0.20\nweekly: $0.10' }] : []) });
  const ex = fakeConv();
  a.track(ex);
  eq(labels(a.accountInfo(ID).conversation.rows), ['Detached sessions: 2 · $0.30'], 'figures: extra rows of the engine\'s, with no figures of its own');

  /* A conversation that throws does not make the section fail. */
  a = make();
  const broken = fakeConv();
  broken.running = () => { throw new Error('gone'); };
  broken.channel = () => { throw new Error('gone'); };
  a.track(broken);
  info = a.accountInfo(ID);
  if (info && Array.isArray(info.rows) && info.rows.length === 2) ok('figures: a conversation whose methods throw still gets an answer');
  else bad(`figures: a conversation whose methods throw: ${JSON.stringify(info)}`);

  a.dispose();
  let after = 0;
  a.onDidChangeAccountInfo(() => { after++; });
  broken.emit({ type: 'title', title: 'x' });
  eq(after, 0, 'figures: after dispose(), a conversation\'s events are no longer heard');
}

async function channelsPart({ eq, tmp }) {
  const { createAccount } = require('../../src/engines/claude/account');
  const chans = [{ name: 'Work', program: '', args: [], env: { CLAUDE_CODE_USE_BEDROCK: '1' } }, { name: 'Personal', program: '', args: [], env: { ANTHROPIC_API_KEY: 'k' } }];
  const a = createAccount({ channels: () => chans, env: {}, home: tmp('ch-home'), managed: '', transcriptOf: () => '' });
  let fired = 0;
  a.onDidChangeAccountInfo(() => { fired++; });
  eq(a.accountInfo('').rows[0].label + ': ' + a.accountInfo('').rows[0].value, 'Sign-in (Work): Amazon Bedrock', 'channels: with no conversation, the default channel');
  const c = fakeConv({ channel: 'Personal' });
  a.track(c);
  eq(labels(a.accountInfo(ID).rows)[0], 'Sign-in (Personal): API key', 'channels: the conversation\'s own channel');
  c.info = programInfo({ tokenSource: 'ANTHROPIC_AUTH_TOKEN', apiProvider: 'firstParty' });
  c.emit({ type: 'options', options: [] });
  eq(labels(a.accountInfo(ID).rows)[0], 'Sign-in (Personal): Auth token', 'channels: what the channel\'s process reported');
  const before = fired;
  c.ch = 'Work';
  c.emit({ type: 'options', options: [] });
  eq(labels(a.accountInfo(ID).rows)[0], 'Sign-in (Work): Amazon Bedrock', 'channels: after a change of channel, the old process\'s answer no longer counts');
  eq(fired - before, 1, 'channels: a change of channel fires');
  a.changed();
  eq(fired - before, 2, 'channels: changed() fires');
}

async function transcriptPart({ eq, ok, bad, tmp }) {
  const { createAccount, afterLastReply } = require('../../src/engines/claude/account');
  const sessions = require('../../src/engines/claude/sessions');
  const cfg = tmp('tr-cfg');
  const cwd = tmp('tr-proj');
  const dir = path.join(cfg, 'projects', sessions.projectName(cwd));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${ID}.jsonl`);
  const t1 = Date.parse('2026-11-02T10:00:00.000Z'), t2 = Date.parse('2026-11-02T10:05:00.000Z');
  const rec = {
    user: { type: 'user', sessionId: ID, isSidechain: false, timestamp: '2026-11-02T09:59:58.000Z', message: { role: 'user', content: 'Where is the retry delay set?' } },
    reply: (t, side = false) => ({ type: 'assistant', sessionId: ID, isSidechain: side, timestamp: new Date(t).toISOString(), message: { role: 'assistant', content: [{ type: 'text', text: 'In config/sync.yml.' }] } }),
    cost: (sessionId, usd) => ({ type: 'cost-state', sessionId, totalCostUSD: usd, totalAPIDuration: 61000, totalAPIDurationWithoutRetries: 60000, totalToolDuration: 50,
      totalLinesAdded: 12, totalLinesRemoved: 1, totalDuration: 125000, startTime: t1 - 125000, modelUsage: { 'claude-opus-5-5': { costUSD: usd } }, hasUnknownModelCost: false }),
  };
  const put = (...rows) => fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  const chans = [{ name: 'Claude Code', program: '', args: [], env: { CLAUDE_CONFIG_DIR: cfg } }];
  const a = createAccount({ channels: () => chans, env: {}, home: tmp('tr-home'), managed: '' });
  const c = fakeConv({ cwd });
  a.track(c);

  put(rec.user, rec.reply(t1), { type: 'last-prompt', sessionId: ID }, rec.cost(ID, 0.5));
  eq(labels(a.accountInfo(ID).conversation.rows), ['Estimated cost: $0.50', 'Total duration (API): 1m 1s', 'Total duration (wall): 2m 5s',
    'Total code changes: 12 lines added, 1 line removed'], 'transcript: the cost-state record after the newest reply');
  put(rec.user, rec.reply(t1), rec.cost(ID, 0.5), rec.user, rec.reply(t2));
  eq(labels(a.accountInfo(ID).rows)[1], 'This conversation: No figures yet', 'transcript: a cost-state record before the newest reply is out of date');
  put(rec.user, rec.reply(t1), rec.cost(ID, 0.5), rec.user, rec.reply(t2), rec.cost(ID2, 0.9));
  eq(labels(a.accountInfo(ID).rows)[1], 'This conversation: No figures yet', 'transcript: the cost-state record of another session does not count');
  put(rec.user, rec.reply(t1), rec.cost(ID, 0.5), rec.user, rec.reply(t2), rec.reply(t2 + 1000, true), rec.cost(ID, 0.75));
  eq(labels(a.accountInfo(ID).conversation.rows)[0], 'Estimated cost: $0.75', 'transcript: a subagent\'s reply after it does not make it out of date');

  /* A row larger than one read of the file's end. */
  const big = { type: 'attachment', sessionId: ID, attachment: { type: 'skill_listing', content: 'x'.repeat(150000) } };
  put(rec.user, rec.reply(t2), big, rec.cost(ID, 0.25), big);
  const r = afterLastReply(file, ID);
  if (r.at === t2 && r.figures && r.figures.costUsd === 0.25) ok('transcript: the newest reply is found behind rows larger than one read');
  else bad(`transcript: behind large rows: ${JSON.stringify(r)}`);
  eq(afterLastReply(path.join(dir, 'missing.jsonl'), ID), { at: null, figures: null }, 'transcript: none for a missing file');

  /* A live answer against the transcript: the newer one counts, and the live one while the process runs. */
  put(rec.user, rec.reply(t1), rec.cost(ID, 0.5));
  const b = createAccount({ channels: () => chans, env: {}, home: tmp('tr-home2'), managed: '', now: () => t1 + 60000 });
  const live = fakeConv({ cwd, usage: () => session(0.3, 30000, 60000, 2, 0) });
  b.track(live);
  live.info = programInfo({ apiProvider: 'bedrock' });
  live.alive = true;
  live.emit({ type: 'options', options: [] });
  await tick();
  eq(labels(b.accountInfo(ID).conversation.rows)[0], 'Estimated cost: $0.30', 'transcript: while the process runs, its own answer counts');
  live.alive = false;
  eq(labels(b.accountInfo(ID).conversation.rows)[0], 'Estimated cost: $0.30', 'transcript: after the process ended, its answer is newer than the transcript\'s reply');
  put(rec.user, rec.reply(t1), rec.user, rec.reply(t1 + 120000), rec.cost(ID, 0.9));
  eq(labels(b.accountInfo(ID).conversation.rows)[0], 'Estimated cost: $0.90', 'transcript: a reply written after the last answer, and the cost-state record after it, count');
  eq(labels(b.accountInfo(ID).rows)[0], 'Sign-in: Amazon Bedrock', 'transcript: the Sign-in row of a process that ended is what it reported');
}

module.exports = async (h) => {
  await formatPart(h);
  await methodPart(h);
  await filesPart(h);
  await figuresPart(h);
  await channelsPart(h);
  await transcriptPart(h);
};
