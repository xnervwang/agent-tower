// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Account section of a Claude Code page's command menu, as Claude Code's panel has it: Switch account and Sign out
 * after Account and usage, listed while the program signs in to an Anthropic account and not with Amazon Bedrock,
 * Google Vertex AI, Microsoft Foundry or another provider, nor with CLAUDE_CODE_SKIP_AUTH_LOGIN (src/host/claude-account.js
 * accountActionsOffered, src/host/claude-extras.js, media/composer.js); what each does; and the page given its commands
 * again when they come or go.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../media/composer.js');
const A = require('../../src/host/claude-account');
const H = require('../../src/host/claude-extras');
const E = require('../../../src/engines/claude/account');
const { createFakeVscode } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const SID = '7a1b2c3d-4e5f-4a60-9b71-8c92d3e4f506';
const LOG_OUT = 'agentTower.chat.logOutOfClaude';
const SIGN_IN = 'agentTower.chat.signIn';
const settle = () => new Promise((r) => setImmediate(r));

/* A VS Code whose settings are `config`, by "<section>.<key>", each as the user's value. */
function vscodeWith(config = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.getConfiguration = (section) => ({
    get: (k, d) => (Object.prototype.hasOwnProperty.call(config, `${section}.${k}`) ? config[`${section}.${k}`] : d),
    inspect: (k) => (Object.prototype.hasOwnProperty.call(config, `${section}.${k}`) ? { globalValue: config[`${section}.${k}`] } : undefined),
  });
  return vscode;
}

/* The host's part of a Claude Code page whose engine says the program signs in as `method` (the Account and usage
   dialog's signIn.method), on channel `channel`; set(method) changes it, as a sign-in or sign-out does. */
function host({ method = 'claudeAi', details = true, env = {}, config = {}, channel = 'Work', onCommands = null, quickPick = null } = {}) {
  const vscode = vscodeWith(config);
  const picks = [];
  vscode.window.showQuickPick = async (items, opts) => { picks.push({ items, opts }); return quickPick ? quickPick(items) : undefined; };
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: SID, cwd: '/w', readSessionChanges: async () => ({ files: [] }) });
  c.options = () => [{ id: 'mode', value: 'default' }, ...(channel ? [{ id: 'channel', value: channel }] : [])];
  let now = method;
  const listeners = new Set();
  const e = {
    accountInfo: () => ({ rows: [], bars: [], links: [], ...(details ? { details: { signIn: { method: now, label: '', plan: '' } } } : {}) }),
    onDidChangeAccountInfo: (fn) => { listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
  };
  const posted = [];
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: (m) => posted.push(m), passesWords: true, env, onCommands: onCommands && (() => onCommands(x)) });
  return {
    vscode, x, posted, picks,
    names: () => x.pageCommands().map((p) => p.name).filter((n) => n === 'login' || n === 'logout'),
    set(m) { now = m; for (const fn of [...listeners]) fn(); },
    commands: (id) => vscode.rec.commands.filter((a) => a[0] === id),
  };
}

test("Switch account and Sign out are offered while Claude Code signs in to an Anthropic account, as Claude Code's panel offers them", () => {
  for (const method of ['claudeAi', 'apiKey', 'authToken', '']) {
    assert.equal(A.accountActionsOffered({ method }), true, `with ${method || 'a process wrapper deciding'}`);
  }
  for (const method of ['bedrock', 'vertex', 'foundry', 'anthropicAws', 'gateway']) {
    assert.equal(A.accountActionsOffered({ method }), false, `not with ${method}: a cloud provider's sign-in`);
  }
  assert.equal(A.accountActionsOffered({ method: 'none' }), false, 'not while no sign-in is found: the panel shows its sign-in page instead');
  assert.equal(A.accountActionsOffered({ method: 'none', promptOff: true }), true, 'unless the prompt to sign in is turned off');
  for (const v of ['1', 'true', 'YES', ' on ']) {
    assert.equal(A.accountActionsOffered({ method: 'claudeAi', env: { CLAUDE_CODE_SKIP_AUTH_LOGIN: v } }), false, `not with CLAUDE_CODE_SKIP_AUTH_LOGIN=${v}`);
  }
  for (const v of ['0', 'false', '']) {
    assert.equal(A.accountActionsOffered({ method: 'claudeAi', env: { CLAUDE_CODE_SKIP_AUTH_LOGIN: v } }), true, `CLAUDE_CODE_SKIP_AUTH_LOGIN=${JSON.stringify(v)} leaves them`);
  }
  for (const method of [undefined, null, 3]) assert.equal(A.accountActionsOffered({ method }), false, 'not while the engine says nothing of the sign-in');
  assert.equal(A.accountActionsOffered(), false);
});

test('the host offers /login and /logout by the sign-in its engine reads, standing in for the program\'s, the setting and variables included', () => {
  const t = host();
  const mine = t.x.pageCommands().filter((p) => p.name === 'login' || p.name === 'logout');
  assert.deepEqual(mine, [
    { name: 'login', description: 'Sign in to Claude with another account', icon: 'account', over: true, bare: true },
    { name: 'logout', description: 'Sign out of Claude on this computer', icon: 'sign-out', over: true, bare: true },
  ]);
  assert.equal(t.x.runs('login') && t.x.runs('logout'), true);
  for (const method of ['apiKey', 'authToken']) assert.deepEqual(host({ method }).names(), ['login', 'logout'], method);
  const bedrock = host({ method: 'bedrock' });
  assert.deepEqual(bedrock.names(), [], 'none with Amazon Bedrock');
  assert.equal(bedrock.x.runs('logout'), false);
  assert.equal(bedrock.x.run('logout', ''), undefined, 'nor run by its name there');
  assert.deepEqual(host({ method: 'none' }).names(), [], 'none while the sign-in card asks for a sign-in');
  assert.deepEqual(host({ method: 'none', config: { 'agentTower.chat.claude.disableLoginPrompt': true } }).names(), ['login', 'logout'], 'with the prompt turned off here');
  assert.deepEqual(host({ method: 'none', config: { 'claudeCode.disableLoginPrompt': true } }).names(), ['login', 'logout'], "or in Claude Code's own setting");
  assert.deepEqual(host({ env: { CLAUDE_CODE_SKIP_AUTH_LOGIN: '1' } }).names(), [], 'none with the variable in the environment');
  assert.deepEqual(host({ config: { 'claudeCode.environmentVariables': [{ name: 'CLAUDE_CODE_SKIP_AUTH_LOGIN', value: 'true' }] } }).names(), [],
    "nor with it among the variables set for Claude Code's own extension");
  assert.deepEqual(host({ details: false }).names(), [], 'none while the engine gives no dialog data for the conversation');
});

test('the menu lists them under Account after Account and usage, in the panel\'s words and with nothing beside them, found by /login and /logout', () => {
  const page = [{ name: 'usage', description: 'View account info and usage', over: true }].concat(host().x.pageCommands().filter((p) => p.name === 'login' || p.name === 'logout'));
  const agent = [{ name: 'compact', description: 'Clear conversation history but keep a summary in context' }, { name: 'logout', description: "The program's" }];
  const how = { agentName: 'Claude Code' };
  const all = C.slashItems(agent, page, '', how);
  assert.deepEqual(all.filter((c) => c.section === 'Account').map((c) => [c.label, c.note || '', c.action, c.name]),
    [['Account and usage', '', 'account-usage', 'usage'], ['Switch account', '', 'login', 'login'], ['Sign out', '', 'logout', 'logout']]);
  assert.equal(all.some((c) => c.section === 'Slash Commands' && c.name === 'logout'), false, "in place of the program's /logout");
  for (const [q, label] of [['logout', 'Sign out'], ['login', 'Switch account']]) {
    const items = C.slashItems(agent, page, q, how);
    assert.equal(items[0].label, label, `/${q} finds ${label} first`);
    assert.deepEqual(C.slashEnter({ items, index: -1, query: q, moved: false }), { pick: 0 }, `/${q} and Enter runs it here`);
  }
  const words = C.slashItems(agent, page, 'sign', how);
  assert.ok(words.some((c) => c.label === 'Sign out') && words.some((c) => c.label === 'Switch account'), 'found by their words');
  const oc = C.slashItems([], [{ name: 'login', description: "OpenCode's" }], '', { agentName: 'OpenCode' });
  assert.deepEqual(oc.map((c) => [c.section, c.name, !!c.action]), [['Slash Commands', 'login', false]], 'a Claude Code page\'s rows alone');
  const none = C.slashItems(agent, page.filter((p) => p.name === 'usage'), '', how);
  assert.deepEqual(none.filter((c) => c.section === 'Account').map((c) => c.label), ['Account and usage'], 'without them while the host does not offer them');
});

test("Sign out runs Log Out of Claude Code for the conversation's channel and folder; typed with words it goes to the program", () => {
  const t = host();
  assert.equal(t.x.run('logout', ''), true);
  assert.deepEqual(t.commands(LOG_OUT), [[LOG_OUT, { channel: 'Work', cwd: '/w' }]]);
  const lone = host({ channel: '' });
  lone.x.run('logout');
  assert.deepEqual(lone.commands(LOG_OUT), [[LOG_OUT, { cwd: '/w' }]], 'the only channel, which Log Out picks without asking');
  assert.equal(t.x.run('logout', 'now'), true);
  assert.deepEqual(t.posted.filter((m) => m.type === 'draft'), [{ type: 'draft', text: '/logout now' }], 'as the panel takes only /logout alone');
  assert.equal(t.commands(LOG_OUT).length, 1);
});

test('Switch account asks how to sign in with the sign-in card\'s ways, then signs in on the conversation\'s channel; nothing is signed out first', async () => {
  const take = (label) => (items) => items.find((i) => i.label === label);
  const t = host({ quickPick: take('Claude.ai subscription') });
  assert.equal(t.x.run('login', ''), true);
  await settle();
  assert.equal(t.picks.length, 1);
  assert.deepEqual(t.picks[0].items.map((i) => [i.label, i.detail]), [
    ['Claude.ai subscription', 'Individual, Team, or Enterprise'],
    ['Anthropic Console', 'Pay for API usage. Creates an API key in your organization’s Claude Code workspace.'],
    ['Bedrock, Foundry, or Vertex', 'Setup guide'],
  ]);
  assert.deepEqual(t.picks[0].opts, { title: 'Switch account', placeHolder: 'How do you want to sign in?' });
  assert.deepEqual(t.commands(SIGN_IN), [[SIGN_IN, 'claude', 'Work']]);
  assert.deepEqual(t.commands(LOG_OUT), [], 'not signed out first: the sign-in replaces the account');
  const consoleWay = host({ quickPick: take('Anthropic Console') });
  consoleWay.x.run('login');
  await settle();
  assert.deepEqual(consoleWay.commands(SIGN_IN), [[SIGN_IN, 'claude', 'Work', { method: 'console' }]]);
  const cloud = host({ quickPick: take('Bedrock, Foundry, or Vertex') });
  cloud.x.run('login');
  await settle();
  assert.deepEqual(cloud.commands(SIGN_IN), []);
  assert.deepEqual(cloud.vscode.rec.opened, ['https://code.claude.com/docs/en/vs-code#use-third-party-providers'], 'the setup guide');
  const away = host();
  away.x.run('login');
  await settle();
  assert.equal(away.picks.length, 1);
  assert.deepEqual(away.commands(SIGN_IN), [], 'Escape signs in to nothing');
  assert.equal(away.x.run('login', 'someone@example.com'), true);
  assert.deepEqual(away.posted.filter((m) => m.type === 'draft'), [{ type: 'draft', text: '/login someone@example.com' }]);
});

test('the page is given its commands again when the rows come or go, and not otherwise', () => {
  let asked = 0;
  const t = host({ onCommands: (x) => { asked += 1; x.pageCommands(); } });
  t.x.onMessage({ type: 'claudeReady' });
  t.set('apiKey');
  assert.equal(asked, 0, 'not before the page has its commands');
  assert.deepEqual(t.names(), ['login', 'logout']);
  t.set('claudeAi');
  assert.equal(asked, 0, 'a change that keeps them');
  t.set('bedrock');
  assert.equal(asked, 1, 'they go with Amazon Bedrock');
  assert.deepEqual(t.names(), []);
  t.set('vertex');
  assert.equal(asked, 1);
  t.set('none');
  assert.equal(asked, 1);
  t.set('claudeAi');
  assert.equal(asked, 2, 'and come back with a claude.ai account');
  t.x.dispose();
  const quiet = host();
  quiet.x.onMessage({ type: 'claudeReady' });
  quiet.x.pageCommands();
  quiet.set('bedrock');
  assert.deepEqual(quiet.names(), [], 'without onCommands they still go on the next ask');
  quiet.x.dispose();
});

test("Log Out runs in the folder it is given, which the program's project settings are read in for what it still signs in with", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-rows-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-rows-project-'));
  fs.mkdirSync(path.join(project, '.claude'));
  fs.writeFileSync(path.join(project, '.claude', 'settings.local.json'), JSON.stringify({ env: { CLAUDE_CODE_USE_BEDROCK: '1' } }));
  const vscode = createFakeVscode();
  vscode.workspace.workspaceFolders = [{ uri: { scheme: 'file', fsPath: '/elsewhere' } }];
  vscode.ProgressLocation = { Notification: 15 };
  vscode.window.withProgress = async (o, fn) => fn();
  const runs = [];
  const engines = () => [{ id: 'claude', label: 'Claude Code', channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], program: async () => '/bin/claude', loginArgs: ['auth', 'login'] }];
  const a = A.createClaudeAccount({ vscode, engines, openUsage: async () => true, env: {}, home, managed: '',
    run: async (command, args, opts) => { runs.push(opts.cwd); return { code: 0, stdout: '{"message":"ok"}', stderr: '' }; } });
  assert.equal(await a.logOut({ channel: 'Claude Code', cwd: project }), true);
  assert.deepEqual(runs, [project]);
  const file = path.join(project, '.claude', 'settings.local.json');
  assert.deepEqual(vscode.rec.infos, [`Signed out of Claude, but CLAUDE_CODE_USE_BEDROCK is still set in ${file}, so Claude Code keeps using Amazon Bedrock.`]);
  await a.logOut({ cwd: 'relative/dir' });
  assert.deepEqual(runs, [project, '/elsewhere'], "a folder that is not absolute leaves the window's first");
});

test("the whole way from the engine's reading of the files: a claude.ai account the program keeps offers the rows, Amazon Bedrock does not", () => {
  const cases = [
    [{ config: { oauthAccount: { emailAddress: 'someone@example.com' } } }, ['login', 'logout']],
    [{ env: { ANTHROPIC_API_KEY: 'made-up' } }, ['login', 'logout']],
    [{ config: { oauthAccount: { emailAddress: 'someone@example.com' } }, env: { CLAUDE_CODE_USE_BEDROCK: '1' } }, []],
    [{ channels: [{ name: 'Claude Code', program: '', args: [], env: { CLAUDE_CODE_USE_VERTEX: '1' } }] }, []],
    [{}, []],
  ];
  for (const [o, want] of cases) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-rows-engine-'));
    if (o.config) fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify(o.config));
    const channels = o.channels || [{ name: 'Claude Code', program: '', args: [], env: {} }];
    const acc = E.createAccount({ channels: () => channels, env: o.env || {}, home, managed: '', transcriptOf: () => '', platform: 'linux',
      managedSources: { peek: () => [], onChange: () => ({ dispose() {} }) } });
    const listeners = new Set();
    acc.track({ id: SID, cwd: '', title: '', on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, programInfo: () => null, running: () => false, channel: () => 'Claude Code' });
    const vscode = vscodeWith();
    const c = createFakeConversation();
    Object.assign(c, { engine: 'claude', id: SID, cwd: '', readSessionChanges: async () => ({ files: [] }), options: () => [{ id: 'mode', value: 'default' }] });
    const e = { accountInfo: (id) => acc.accountInfo(id), onDidChangeAccountInfo: (fn) => acc.onDidChangeAccountInfo(fn) };
    const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: () => {}, passesWords: true, env: {} });
    assert.deepEqual(x.pageCommands().map((p) => p.name).filter((n) => n === 'login' || n === 'logout'), want, JSON.stringify(o));
    x.dispose();
    acc.dispose();
  }
});
