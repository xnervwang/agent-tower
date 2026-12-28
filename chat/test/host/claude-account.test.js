// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's account from the host (src/host/claude-account.js, src/host/claude-extras.js): Log out with
 * `claude auth logout` in Claude Code's words, View details opening the Account and usage dialog, /usage and its data,
 * Report a problem and its notifications, and the sign-in card a page shows while Claude Code has no sign-in; and how
 * chat/index.js and package.json take the two commands.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const A = require('../../src/host/claude-account');
const X = require('../../src/host/claude-extras');
const { createFakeVscode } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const settle = () => new Promise((r) => setTimeout(r, 10));

/* ---------- Log out ---------- */

test('claude auth logout\'s answer is read as Claude Code\'s panel reads it', () => {
  assert.deepEqual(A.logoutResult({ code: 0, stdout: '{"message":"Successfully logged out"}\n' }), { ok: true });
  assert.deepEqual(A.logoutResult({ code: 0, stdout: 'noise\n{"message":"Logged out, but the revoke was not confirmed","revokeUrl":"https://claude.ai/settings"}' }),
    { ok: true, unconfirmed: { message: 'Logged out, but the revoke was not confirmed', url: 'https://claude.ai/settings' } });
  assert.deepEqual(A.logoutResult({ code: 0, stdout: '{"message":"Some credentials were left","left":["keychain"]}' }), { ok: false, remains: 'Some credentials were left' });
  assert.deepEqual(A.logoutResult({ code: 1, stdout: '' }), { ok: false });
  assert.deepEqual(A.logoutResult({ code: 0, stdout: '' }), { ok: true }, 'a program that ends well without a readable answer');
  assert.deepEqual(A.logoutNotice({ ok: true }, null), { level: 'info', text: 'Signed out of Claude', buttons: [], url: '' });
  const still = { name: 'ANTHROPIC_API_KEY', from: 'the environment VS Code runs in', note: 'Signed out, but ANTHROPIC_API_KEY is still set in the environment VS Code runs in. Claude Code may use it until it is unset.' };
  assert.equal(A.logoutNotice({ ok: true }, still).text, still.note);
  assert.deepEqual(A.logoutNotice({ ok: false }, still), { level: 'error', text: A.NOT_FINISHED, buttons: ['Show logs'], url: '' });
  assert.equal(A.logoutNotice({ ok: false, remains: 'Left one', revokeUrl: 'https://claude.ai/r' }, null).text, 'Left one A Claude account sign-in may still work until you revoke it at https://claude.ai/r');
});

const HOME = fs.mkdtempSync(path.join(require('os').tmpdir(), 'claude-account-home-'));

function account(over = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.workspaceFolders = [{ uri: { scheme: 'file', fsPath: '/w' } }];
  const progress = [];
  vscode.ProgressLocation = { Notification: 15 };
  vscode.window.withProgress = async (o, fn) => { progress.push(o); return fn(); };
  const runs = [];
  const changed = [];
  const channels = over.channels || [{ name: 'Claude Code', program: '', args: [], env: { CLAUDE_CONFIG_DIR: '/cfg' } }];
  const engines = () => [{ id: 'claude', label: 'Claude Code', channels: () => channels, program: async () => '/bin/claude', loginArgs: ['auth', 'login'] }];
  const opened = [];
  const a = A.createClaudeAccount({ vscode, engines, openUsage: async (id) => { opened.push(id); return true; }, front: () => over.front || '',
    env: over.env || {}, home: HOME, managed: '',
    accountChanged: () => changed.push(1), run: over.run || (async (command, args, opts) => { runs.push({ command, args, opts }); return over.result || { code: 0, stdout: '{"message":"ok"}', stderr: '' }; }) });
  return { vscode, a, runs, changed, opened, progress };
}

test('Log out runs claude auth logout --json with the channel\'s program and environment at once, as Claude Code\'s Logout does, says so and has Account & usage read again', async () => {
  const t = account();
  assert.equal(await t.a.logOut({ stillSet: { note: 'Signed out, but X is still set.' } }), true);
  assert.deepEqual(t.vscode.rec.warnings, [], 'no "Log out?" first: Claude Code\'s Logout does not ask');
  assert.deepEqual(t.progress, [{ location: 15, title: 'Signing out of Claude…' }]);
  assert.deepEqual([t.runs[0].command, t.runs[0].args, t.runs[0].opts.env.CLAUDE_CONFIG_DIR, t.runs[0].opts.cwd, t.runs[0].opts.timeout],
    ['/bin/claude', ['auth', 'logout', '--json'], '/cfg', '/w', 60000]);
  await settle();
  assert.deepEqual(t.vscode.rec.infos, ['Signed out, but X is still set.']);
  assert.equal(t.changed.length, 1);
  const plain = account();
  await plain.a.logOut();
  await settle();
  assert.deepEqual(plain.vscode.rec.infos, ['Signed out of Claude'], 'from the palette, with nothing else to sign in with');
});

test('Log out from the palette says what the program still signs in with: Amazon Bedrock, a key variable; a wrapper\'s channel says credentials may remain', async () => {
  const bedrock = account({ channels: [{ name: 'Claude Code', program: '', args: [], env: { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'us-west-2' } }] });
  assert.equal(await bedrock.a.logOut(), true);
  await settle();
  assert.deepEqual(bedrock.vscode.rec.infos, ['Signed out of Claude, but CLAUDE_CODE_USE_BEDROCK is still set in the Claude Code channel, so Claude Code keeps using Amazon Bedrock.'],
    'not "Signed out of Claude" while the conversations go on with Bedrock');
  const key = account({ env: { ANTHROPIC_API_KEY: 'made-up' } });
  await key.a.logOut();
  await settle();
  assert.deepEqual(key.vscode.rec.infos, ['Signed out, but ANTHROPIC_API_KEY is still set in the environment VS Code runs in. Claude Code may use it until it is unset.']);
  const wrapped = account({ channels: [{ name: 'Claude Code', program: '/w/wrap', args: [], env: {}, wrapper: true }] });
  await wrapped.a.logOut();
  await settle();
  assert.deepEqual(wrapped.vscode.rec.infos, [A.THROUGH_WRAPPER]);
  assert.match(A.THROUGH_WRAPPER, /^Signed out, but credentials may remain on this computer\. If your process wrapper uses another machine or a container, run “claude auth logout” in a terminal on this computer\.$/);
});

test('a second Log out while one runs waits for it instead of running the program again', async () => {
  let finish = null;
  const runs = [];
  const t = account({ run: (command, args) => { runs.push(args); return new Promise((r) => { finish = () => r({ code: 0, stdout: '', stderr: '' }); }); } });
  const tick = () => new Promise((r) => setImmediate(r));
  const first = t.a.logOut();
  const second = t.a.logOut();
  await tick();
  assert.equal(runs.length, 1);
  finish();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  const third = t.a.logOut();
  await tick();
  assert.equal(runs.length, 2, 'once it ended, another runs');
  finish();
  assert.equal(await third, true);
});

test('Log out does nothing when no channel is picked, and a failure says so with Show logs', async () => {
  const two = [{ name: 'Work', program: '', args: [], env: {} }, { name: 'Home', program: '', args: [], env: {} }];
  const no = account({ channels: two });
  no.vscode.window.showQuickPick = async () => undefined;
  assert.equal(await no.a.logOut({}), false);
  assert.deepEqual(no.runs, []);
  const bad = account({ result: { code: 1, stdout: '', stderr: 'boom' } });
  let shownWith = null;
  bad.vscode.window.showErrorMessage = async (m, ...items) => { shownWith = [m, ...items]; return 'Show logs'; };
  let logs = 0;
  const a = A.createClaudeAccount({ vscode: bad.vscode, engines: () => [{ id: 'claude', label: 'Claude Code', channels: () => [{ name: 'C', program: '', args: [], env: {} }], program: async () => '/bin/claude' }],
    openUsage: async () => true, showLogs: () => { logs++; }, run: async () => ({ code: 1, stdout: '', stderr: 'boom' }), env: {}, home: HOME, managed: '' });
  assert.equal(await a.logOut({}), false);
  await settle();
  assert.match(shownWith[0], /Couldn’t finish signing out, so some credentials may remain on this computer\. Try again\.$/);
  assert.deepEqual(shownWith.slice(1), ['Show logs']);
  assert.equal(logs, 1);
});

test('with several channels Log out uses the one the link names, else asks which', async () => {
  const two = [{ name: 'Work', program: '/opt/work-claude', args: ['--x'], env: {} }, { name: 'Home', program: '', args: [], env: {} }];
  const named = account({ channels: two });
  await named.a.logOut({ channel: 'Work' });
  assert.deepEqual([named.runs[0].command, named.runs[0].args], ['/opt/work-claude', ['--x', 'auth', 'logout', '--json']]);
  assert.deepEqual(named.vscode.rec.warnings, [], 'no question first, with several channels either');
  const asked = account({ channels: two });
  asked.vscode.window.showQuickPick = async (names) => names[1];
  await asked.a.logOut({});
  assert.equal(asked.runs[0].command, '/bin/claude', 'the channel picked, Home, uses the program found');
});

test('View details opens the dialog for the conversation it names, else for the Claude Code tab in front', async () => {
  const t = account({ front: 'front-1' });
  assert.equal(await t.a.openDetails({ sessionId: 's1' }), true);
  assert.equal(await t.a.openDetails(), true);
  assert.deepEqual(t.opened, ['s1', 'front-1']);
  const none = account();
  assert.equal(await none.a.openDetails(), false);
  assert.deepEqual(none.vscode.rec.infos, ['Open a Claude Code conversation to see its account and usage.']);
});

test('the session list gets the dialog\'s words and figures of the conversation View details names, to draw it in place as the Sessions view does', () => {
  const vscode = createFakeVscode();
  const asked = [];
  const details = { signIn: { method: 'bedrock', label: 'Amazon Bedrock' }, account: {}, figures: { costUsd: 0.5, apiMs: 1000, wallMs: 2000, added: 3, removed: 4 },
    models: [{ model: 'claude-opus-5-5', costUsd: 0.5, inputTokens: 10, outputTokens: 5 }], limits: [], at: 5 };
  const engine = { id: 'claude', label: 'Claude Code', channels: () => [], program: async () => '', accountInfo: (id) => { asked.push(id); return id === 's1' ? { rows: [], links: [], details } : { rows: [], links: [] }; } };
  const a = A.createClaudeAccount({ vscode, engines: () => [engine], openUsage: async () => true });
  const got = a.detailsView({ sessionId: 's1' }, 0);
  assert.deepEqual(got.view.account, [['Sign-in', 'Amazon Bedrock']], 'the account\'s lines as the dialog has them');
  assert.equal(got.view.usage.kind, 'session');
  assert.deepEqual(got.view.usage.models.map((m) => m.label), ['Opus 5.5'], 'the models by the panel\'s names');
  assert.equal(got.view.manageUrl, undefined, 'no Manage usage link without a claude.ai sign-in');
  const ai = A.createClaudeAccount({ vscode, engines: () => [{ ...engine, accountInfo: () => ({ details: { signIn: { method: 'claudeAi' }, account: { email: 'a@example.com' }, limits: [], at: 5 } }) }], openUsage: async () => true });
  assert.equal(ai.detailsView({ sessionId: 's1' }).view.manageUrl, 'https://claude.ai/settings/usage', 'a claude.ai sign-in links Manage usage');
  assert.equal(a.detailsView({ sessionId: 's2' }), null, 'none while the engine has no figures for the conversation');
  assert.equal(a.detailsView({}), null, 'none for no conversation');
  assert.deepEqual(asked, ['s1', 's2']);
  const broken = A.createClaudeAccount({ vscode, engines: () => [{ ...engine, accountInfo: () => { throw new Error('gone'); } }], openUsage: async () => true });
  assert.equal(broken.detailsView({ sessionId: 's1' }), null, 'none when the engine fails');
  a.register();
  assert.ok(vscode.rec.registered.has('agentTower.chat.claudeAccountUsageView'), 'registered for the session list');
});

test('the two commands are registered, in package.json and by chat/index.js', () => {
  const ids = PKG.contributes.commands.map((c) => c.command);
  for (const [id, when, where] of [['agentTower.chat.logOutOfClaude', 'isWorkspaceTrusted', 'in the palette of a trusted workspace'],
    ['agentTower.chat.openClaudeAccountUsage', 'false', 'left out of the palette: View details in Account & usage and /usage run it']]) {
    assert.ok(ids.includes(id), id);
    assert.equal((PKG.contributes.menus.commandPalette.find((m) => m.command === id) || {}).when, when, `${id} ${where}`);
  }
  const t = account();
  t.a.register();
  assert.ok(t.vscode.rec.registered.has('agentTower.chat.logOutOfClaude') && t.vscode.rec.registered.has('agentTower.chat.openClaudeAccountUsage'));
  assert.match(INDEX, /require\('\.\/src\/host\/claude-account'\)\.createClaudeAccount\(/);
  assert.match(INDEX, /subs\.push\(\.\.\.claudeAccount\.register\(\)\);/);
  assert.match(INDEX, /c\.post\(\{ type: 'claudeOpenDialog', kind: 'usage' \}\);/);
});

/* ---------- /usage, Report a problem and the sign-in card, from the page's host part ---------- */

const DETAILS = { sessionId: 'conv-1', title: 't', signIn: { method: 'bedrock', label: 'Amazon Bedrock', plan: '' }, account: { email: '', organization: '', subscriptionType: '' },
  figures: { costUsd: 0.5, apiMs: 1, wallMs: 2, added: 3, removed: 4 }, models: [], subscription: '', limits: [], at: 5 };

function extras(over = {}) {
  const vscode = createFakeVscode();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-1';
  c.cwd = '/w';
  c.readSessionChanges = async () => ({ files: [] });
  c.options = () => [{ id: 'mode', value: 'default' }, { id: 'channel', value: 'Work' }];
  Object.assign(c, over.conv || {});
  const listeners = new Set();
  const e = over.engine === null ? null : { accountInfo: over.accountInfo || (() => ({ rows: [], links: [], details: DETAILS })),
    onDidChangeAccountInfo: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; } };
  const posted = [];
  const x = X.createClaudeExtras({ vscode, conversation: c, engine: () => e, post: (m) => posted.push(m), passesWords: true });
  return { vscode, c, e, x, posted, listeners, of: (type) => posted.filter((m) => m.type === type) };
}

test('/usage is offered while the engine gives Account & usage, opens the dialog, and fills it with the engine\'s details', async () => {
  const t = extras();
  const usage = t.x.pageCommands().find((c) => c.name === 'usage');
  assert.deepEqual(usage, { name: 'usage', description: 'View account info and usage', icon: 'graph', over: true, bare: true });
  assert.equal(t.x.run('usage', ''), true);
  assert.deepEqual(t.of('claudeOpenDialog').pop(), { type: 'claudeOpenDialog', kind: 'usage' });
  t.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 3 });
  await settle();
  assert.deepEqual(t.of('claudeDialog').pop(), { type: 'claudeDialog', kind: 'usage', seq: 3, state: 'ready', data: DETAILS });
  const early = extras({ accountInfo: () => ({ rows: [], links: [] }) });
  early.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 1 });
  await settle();
  assert.equal(early.of('claudeDialog').pop().error, 'Claude Code has not reported this session’s account yet.');
  assert.equal(extras({ engine: null }).x.pageCommands().some((c) => c.name === 'usage'), false, 'not before the engine is there');
});

test('/feedback and /bug are offered while Claude Code lists Report a problem, and open its box with the words typed after them', () => {
  const box = { offered: true, savesLocally: true, title: 'Feedback', button: 'Save report' };
  const t = extras({ conv: { feedback: () => box, submitFeedback: async () => ({}) } });
  assert.deepEqual(t.x.pageCommands().find((c) => c.name === 'feedback'),
    { name: 'feedback', description: 'Send feedback to Anthropic or report a bug', icon: 'feedback', over: true, args: true });
  assert.deepEqual(t.x.pageCommands().find((c) => c.name === 'bug'),
    { name: 'bug', description: 'Send feedback to Anthropic or report a bug', icon: 'feedback', over: true, args: true, filterOnly: true }, 'a row of its own');
  assert.equal(t.x.runs('bug'), true);
  t.x.run('bug', '  the diff is empty ');
  assert.deepEqual(t.of('claudeOpenDialog').pop(), { type: 'claudeOpenDialog', kind: 'feedback', report: 'the diff is empty', feedback: box });
  const off = extras({ conv: { feedback: () => ({ offered: false }), submitFeedback: async () => ({}) } });
  assert.equal(off.x.runs('feedback'), true, 'listed while the program says nothing of reports too, to say so when picked');
  const org = extras({ conv: { feedback: () => ({ offered: false, turnedOff: true, productDisabled: true }), submitFeedback: async () => ({}) } });
  assert.deepEqual([org.x.runs('feedback'), org.x.runs('bug')], [true, true],
    'once a turn said the organization refuses feedback, /feedback and /bug are still the panel\'s, which says so when they are picked');
  assert.equal(extras({ conv: { feedback: () => box } }).x.runs('feedback'), false, 'nor without the engine\'s call');
});

test('a report goes to the engine; one saved here says where with Show folder, which shows it in the file manager', async () => {
  const calls = [];
  const t = extras({ conv: { feedback: () => ({ offered: true }), submitFeedback: async (text) => { calls.push(['submit', text]); return { feedbackId: 'f1', notice: 'Report saved.', bundlePath: '/h/.claude/feedback-bundles/f1.zip' }; },
    feedbackFolder: async (file) => { calls.push(['folder', file]); return { folder: '/h/.claude/feedback-bundles', file }; } } });
  t.vscode.window.showInformationMessage = async (m, ...items) => { t.vscode.rec.infos.push([m.replace(/^\[[^\]]*\] /, ''), ...items]); return 'Show folder'; };
  t.x.onMessage({ type: 'claudeOp', seq: 7, kind: 'feedbackSubmit', text: 'slow' });
  await settle();
  assert.deepEqual(t.of('claudeOpDone').pop(), { type: 'claudeOpDone', seq: 7, kind: 'feedbackSubmit', ok: true, data: { feedbackId: 'f1', notice: 'Report saved.', bundlePath: '/h/.claude/feedback-bundles/f1.zip' } });
  assert.deepEqual(t.vscode.rec.infos, [['Report saved.', 'Show folder']]);
  assert.deepEqual(calls, [['submit', 'slow'], ['folder', '/h/.claude/feedback-bundles/f1.zip']]);
  const shown = t.vscode.rec.commands.find((c) => c[0] === 'revealFileInOS');
  assert.equal(shown && shown[1].fsPath, '/h/.claude/feedback-bundles');
  const failed = extras({ conv: { feedback: () => ({ offered: true }), submitFeedback: async () => ({ error: 'your organization does not accept feedback' }) } });
  failed.x.onMessage({ type: 'claudeOp', seq: 1, kind: 'feedbackSubmit', text: 'x' });
  await settle();
  assert.deepEqual([failed.of('claudeOpDone').pop().ok, failed.of('claudeOpDone').pop().error.message], [false, 'your organization does not accept feedback']);
  assert.deepEqual(failed.vscode.rec.errors, ['your organization does not accept feedback']);
});

test('the sign-in card shows while the engine finds no sign-in or a turn failed for want of one, and its Sign in signs in on the channel', async () => {
  let links = [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }];
  const t = extras({ accountInfo: () => ({ rows: [], links }) });
  t.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true });
  links = [];
  for (const fn of t.listeners) fn();
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'a sign-in found takes it away');
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Invalid API key · Please run /login' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true });
  const n = t.of('claudeSignIn').length;
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'again' } });
  assert.equal(t.of('claudeSignIn').length, n, 'said once');
  t.x.onEvent({ type: 'turnEnd', reason: 'end' });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false });
  t.x.onMessage({ type: 'claudeSignIn' });
  await settle();
  assert.deepEqual(t.vscode.rec.commands.find((c) => c[0] === 'agentTower.chat.signIn'), ['agentTower.chat.signIn', 'claude', 'Work']);
  t.x.dispose();
  assert.equal(t.listeners.size, 0);
});

test('while claudeCode.disableLoginPrompt is on the sign-in card does not show, even after a turn failed for want of a sign-in; turning it off shows it', () => {
  const links = [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['claude'] }];
  const t = extras({ accountInfo: () => ({ rows: [], links }) });
  let off = true;
  const changes = new Set();
  t.vscode.workspace.getConfiguration = (section) => ({ get: (k, d) => (section === 'claudeCode' && k === 'disableLoginPrompt' ? off : d), inspect: () => undefined });
  t.vscode.workspace.onDidChangeConfiguration = (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; };
  const flip = (v) => { off = v; for (const fn of changes) fn({ affectsConfiguration: (k) => k === 'claudeCode.disableLoginPrompt' }); };
  t.x.onMessage({ type: 'claudeReady' });
  assert.deepEqual(t.of('claudeSignIn'), [], 'no card while the setting is on');
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Invalid API key · Please run /login' } });
  assert.deepEqual(t.of('claudeSignIn'), [], 'nor after a turn that ended for want of a sign-in');
  flip(false);
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true }, 'turning the setting off shows the card');
  flip(true);
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'and turning it on again takes it away');
  t.x.dispose();
  assert.equal(changes.size, 0, 'the page stops listening to the setting when it goes');
});

test('a change of Claude Code\'s process wrapper or of the channels takes away the card a turn left that ended for want of a sign-in', () => {
  const t = extras({ accountInfo: () => ({ rows: [], links: [] }) });
  const changes = new Set();
  t.vscode.workspace.getConfiguration = () => ({ get: (k, d) => d, inspect: () => undefined });
  t.vscode.workspace.onDidChangeConfiguration = (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; };
  const change = (key) => { for (const fn of changes) fn({ affectsConfiguration: (k) => k === key }); };
  t.x.onMessage({ type: 'claudeReady' });
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true });
  change('editor.fontSize');
  assert.equal(t.of('claudeSignIn').length, 1, 'another setting leaves it');
  change('claudeCode.claudeProcessWrapper');
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'the wrapper set takes it away, as the program will start otherwise');
  t.x.onEvent({ type: 'turnEnd', reason: 'error', error: { kind: 'auth', message: 'again' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true }, 'a turn that fails again under the new settings shows it again');
  change('agentTower.chat.claude.channels');
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'and so does a change of the channels');
  t.x.dispose();
});

test('a page that opens the conversation again after the wrapper or the channels changed does not show the card for a turn that failed before', () => {
  const failedAt = Date.now() - 60000;
  let info = { rows: [], links: [] };
  const t = extras({ accountInfo: () => info });
  t.x.onMessage({ type: 'claudeReady' });
  /* The engine says the channels changed after the turn failed (account.js launchChangedAt), as a page opening the
     conversation again replays that turn. */
  info = { rows: [], links: [], launchChangedAt: failedAt + 1000 };
  t.x.onEvent({ type: 'turnEnd', reason: 'error', at: failedAt, error: { kind: 'auth', message: 'Not logged in · Please run /login' } });
  assert.equal(t.of('claudeSignIn').some((m) => m.needed), false, 'the replayed turn from before the change shows no card');
  t.x.onEvent({ type: 'turnEnd', reason: 'error', at: failedAt + 5000, error: { kind: 'auth', message: 'still not' } });
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: true, failed: true }, 'a turn that fails after the change does');
  info = { rows: [], links: [], launchChangedAt: failedAt + 9000 };
  for (const fn of t.listeners) fn();
  assert.deepEqual(t.of('claudeSignIn').pop(), { type: 'claudeSignIn', needed: false }, 'and a later change heard from the engine takes it away');
  t.x.dispose();
});
