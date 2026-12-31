// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Account section of a Claude Code page's command menu, as Claude Code's panel has it: Switch account and Sign out
 * after Account and usage, listed while the program signs in to an Anthropic account and not with Amazon Bedrock,
 * Google Vertex AI, Microsoft Foundry or another provider, nor with CLAUDE_CODE_SKIP_AUTH_LOGIN (src/host/claude-account.js
 * accountActionsOffered, src/host/claude-extras.js, media/composer.js); what each does; the page given its commands
 * again when they come or go (chat/index.js onCommands); and where neither is offered, /login and /logout typed in full
 * saying they are not available here instead of going to the program (`unlisted` page commands, src/ui/chat-panel.js,
 * media/chat.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../../media/composer.js');
const P = require('../../media/chat.js');
const A = require('../../src/host/claude-account');
const H = require('../../src/host/claude-extras');
const E = require('../../../src/engines/claude/account');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PAGE_JS = chatText.script();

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
function host({ method = 'claudeAi', details = true, env = {}, config = {}, channel = 'Work', onCommands = null } = {}) {
  const vscode = vscodeWith(config);
  const picks = [];
  vscode.window.showQuickPick = async (items, opts) => { picks.push({ items, opts }); return undefined; };
  const c = createFakeConversation();
  Object.assign(c, { engine: 'claude', id: SID, cwd: '/w', readSessionChanges: async () => ({ files: [] }) });
  c.options = () => [{ id: 'mode', value: 'default' }, ...(channel ? [{ id: 'channel', value: channel }] : [])];
  let now = method;
  const listeners = new Set();
  const e = {
    /* set(null): the engine says nothing of the sign-in. */
    accountInfo: () => ({ rows: [], bars: [], links: [], ...(details && now !== null ? { details: { signIn: { method: now, label: '', plan: '' } } } : {}) }),
    onDidChangeAccountInfo: (fn) => { listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
  };
  const posted = [];
  const x = H.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: (m) => posted.push(m), passesWords: true, env, onCommands: onCommands && (() => onCommands(x)) });
  return {
    vscode, x, posted, picks, conversation: c,
    /* The account's commands the menu lists, and those it leaves out (`unlisted`). */
    names: () => x.pageCommands().filter((p) => (p.name === 'login' || p.name === 'logout') && !p.unlisted).map((p) => p.name),
    unlisted: () => x.pageCommands().filter((p) => p.unlisted === true).map((p) => p.name),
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
  assert.deepEqual(bedrock.names(), [], 'none listed with Amazon Bedrock');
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
  assert.equal(all.some((c) => c.section === 'Slash Commands' && c.name === 'logout' && !c.page), true, "the program's /logout beside it, as the panel lists the program's commands");
  for (const [q, label] of [['logout', 'Sign out'], ['login', 'Switch account']]) {
    const items = C.slashItems(agent, page, q, how);
    const at = items.findIndex((c) => c.label === label);
    assert.ok(at >= 0, `/${q} finds ${label}`);
    const picked = C.slashEnter({ items, index: -1, query: q, moved: false });
    assert.deepEqual([items[picked.pick].page, items[picked.pick].name], [true, q], `/${q} and Enter runs it here`);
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

test('Switch account shows the sign-in page over the conversation, with its Cancel; its ways sign in on the conversation\'s channel, and nothing is signed out first', async () => {
  const t = host();
  const asked = () => t.posted.filter((m) => m.type === 'claudeSignIn');
  const run = t.vscode.commands.executeCommand;
  t.vscode.commands.executeCommand = async (...a) => { await run(...a); return a[0] === SIGN_IN ? true : undefined; };
  t.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(asked(), [], 'signed in: no page of its own accord');
  assert.equal(t.x.run('login', ''), true);
  assert.deepEqual(asked(), [{ type: 'claudeSignIn', needed: true }], 'the sign-in page, though a sign-in is found');
  assert.deepEqual(t.picks, [], 'no quick pick');
  t.x.onMessage({ type: 'claudeSignIn', method: 'console' });
  await settle();
  assert.deepEqual(t.commands(SIGN_IN), [[SIGN_IN, 'claude', 'Work', { method: 'console' }]]);
  assert.deepEqual(t.commands(LOG_OUT), [], 'not signed out first: the sign-in replaces the account');
  t.set('apiKey');
  assert.deepEqual(t.posted.slice(-2), [{ type: 'claudeSignIn', needed: false }, { type: 'claudeSignInState', state: 'idle' }], 'the terminal\'s sign-in found one: the page goes');
  t.x.run('login');
  assert.deepEqual(asked().pop(), { type: 'claudeSignIn', needed: true });
  t.x.onMessage({ type: 'claudeSignInClose' });
  assert.deepEqual(asked().pop(), { type: 'claudeSignIn', needed: false }, 'Cancel puts it away, back to the conversation');
  t.x.onEvent({ type: 'turnEnd', reason: 'end' });
  assert.equal(asked().length, 4, 'and a turn that goes through leaves it away');
  assert.equal(t.x.run('login', 'someone@example.com'), true);
  assert.deepEqual(t.posted.filter((m) => m.type === 'draft'), [{ type: 'draft', text: '/login someone@example.com' }], 'typed with words it goes to the program');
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
    assert.deepEqual(x.pageCommands().filter((p) => (p.name === 'login' || p.name === 'logout') && !p.unlisted).map((p) => p.name), want, JSON.stringify(o));
    x.dispose();
    acc.dispose();
  }
});

test("where neither is offered, /login and /logout come unlisted: typed in full they say they are not available here, as Claude Code's panel says it, and go nowhere else", async () => {
  const t = host({ method: 'bedrock' });
  assert.deepEqual(t.x.pageCommands().filter((p) => p.unlisted === true), [
    { name: 'login', description: 'Sign in to Claude with another account', icon: 'account', over: true, bare: true, unlisted: true },
    { name: 'logout', description: 'Sign out of Claude on this computer', icon: 'sign-out', over: true, bare: true, unlisted: true },
  ]);
  assert.equal(t.x.runs('login') && t.x.runs('logout'), true);
  assert.equal(t.x.run('logout', ''), true);
  assert.equal(t.x.run('login'), true);
  assert.deepEqual(t.posted.filter((m) => m.type === 'note').map((m) => m.text), ["/logout isn't available in this environment.", "/login isn't available in this environment."]);
  await settle();
  assert.deepEqual([t.commands(LOG_OUT), t.commands(SIGN_IN), t.picks.length], [[], [], 0], 'nothing signed in or out');
  assert.equal(t.x.run('logout', 'now'), true);
  assert.deepEqual(t.posted.filter((m) => m.type === 'draft'), [{ type: 'draft', text: '/logout now' }], 'with words it goes to the program, as the panel takes only the name alone');
  for (const o of [{ method: 'none' }, { method: 'vertex' }, { env: { CLAUDE_CODE_SKIP_AUTH_LOGIN: '1' } }]) assert.deepEqual(host(o).unlisted(), ['login', 'logout'], JSON.stringify(o));
  assert.deepEqual(host().unlisted(), [], 'none while the menu lists them');
  const unknown = host({ details: false });
  assert.deepEqual([unknown.unlisted(), unknown.names(), unknown.x.runs('logout')], [[], [], false], 'nor while the engine says nothing of the sign-in: typed, they go to the program as before');
  const theirs = host({ method: 'bedrock' });
  theirs.conversation.commands = () => [{ name: 'login', description: "The program's" }];
  assert.deepEqual(theirs.unlisted(), ['logout'], "the program's own /login is left to it, as the panel leaves a command the program lists");
  assert.equal(theirs.x.runs('login'), false);
});

test('the menu leaves the unlisted ones out, words typed included; Enter then sends the text, which the page takes as their names typed in full', () => {
  const page = [{ name: 'usage', description: 'View account info and usage', over: true }].concat(host({ method: 'bedrock' }).x.pageCommands().filter((p) => p.name === 'login' || p.name === 'logout'));
  const how = { agentName: 'Claude Code' };
  for (const q of ['', 'log', 'login', 'logout', 'sign']) {
    assert.equal(C.slashItems([], page, q, how).some((c) => c.name === 'login' || c.name === 'logout'), false, `not listed for "${q}"`);
  }
  assert.deepEqual(C.slashItems([], page, '', how).filter((c) => c.section === 'Account').map((c) => c.label), ['Account and usage']);
  const items = C.slashItems([], page, 'logout', how);
  assert.deepEqual(C.slashEnter({ items, index: -1, query: 'logout', moved: false }), { send: true });
  const given = page.map((c) => ({ ...c, run() {} }));
  assert.equal(P.bareOver('/logout', given).name, 'logout');
  assert.equal(P.bareOver(' /login ', given).name, 'login');
  assert.equal(P.bareOver('/logout now', given), null, 'with words after it, it goes to the program');
  assert.deepEqual(C.slashItems([], [{ name: 'hidden', description: '', over: true, unlisted: true }], 'hidden', {}), [], "on any agent's page");
});

test('the window hands the page `unlisted` as the host gives it, and the page keeps it on the commands it runs', () => {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
    pageCommands: () => [{ name: 'logout', description: 'Sign out of Claude on this computer', icon: 'sign-out', over: true, unlisted: true }, { name: 'usage', description: 'Usage', over: true, unlisted: 'yes' }] });
  try {
    panel.fromPage({ type: 'ready' });
    const last = panel.posted.filter((m) => m.type === 'commands').pop();
    assert.deepEqual(last.page, [{ name: 'logout', description: 'Sign out of Claude on this computer', icon: 'sign-out', over: true, unlisted: true },
      { name: 'usage', description: 'Usage', icon: '', over: true }], 'only `unlisted: true` is handed on');
  } finally { chat.dispose(); }
  assert.match(PAGE_JS, /\.\.\.\(c\.unlisted === true \? \{ unlisted: true \} : \{\}\),\n\s*run: \(\) => api\.postMessage\(\{ type: 'pageCommand', name: c\.name \}\) \}\)\);/);
  assert.match(PAGE_JS, /const bare = P\.bareOver\(text, pageCommands\(\)\);/, 'the text typed is matched against every command of the page, the unlisted ones included');
});

test("chat/index.js has a Claude Code tab's page take its commands again when the rows come or go, and through a chat tab the page then has them", () => {
  assert.match(INDEX, /createClaudeExtras\(\{ vscode, conversation: conv,[\s\S]{0,600}?onCommands: \(\) => chat\.postCommands\(\),[\s\S]{0,300}?passesWords: true,[\s\S]{0,300}?\}\) : null;/);
  let chat = null;
  const t = host({ onCommands: () => chat.postCommands() });
  const panel = createFakePanel();
  t.conversation.turns = [];
  chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: t.conversation, listModels: async () => [], respond() {},
    pageCommands: () => t.x.pageCommands() });
  try {
    panel.fromPage({ type: 'ready' });
    t.x.onMessage({ type: 'claudeReady' });
    const given = () => panel.posted.filter((m) => m.type === 'commands');
    const account = (m) => m.page.filter((p) => p.name === 'login' || p.name === 'logout').map((p) => `${p.name}${p.unlisted ? ' unlisted' : ''}`);
    const before = given().length;
    assert.deepEqual(account(given().pop()), ['login', 'logout']);
    t.set('bedrock');
    assert.equal(given().length, before + 1, 'given again at once');
    assert.deepEqual(account(given().pop()), ['login unlisted', 'logout unlisted']);
    t.set('vertex');
    assert.equal(given().length, before + 1, 'not again for a change that keeps them as they are');
    t.set('claudeAi');
    assert.equal(given().length, before + 2);
    assert.deepEqual(account(given().pop()), ['login', 'logout']);
    t.set(null);
    assert.equal(given().length, before + 3, 'the engine saying nothing of the sign-in takes them away');
    assert.deepEqual(account(given().pop()), []);
    t.set('foundry');
    assert.equal(given().length, before + 4, 'the unlisted ones coming is a change too');
    assert.deepEqual(account(given().pop()), ['login unlisted', 'logout unlisted']);
  } finally { chat.dispose(); t.x.dispose(); }
});
