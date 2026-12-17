// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * No Log out while Codex uses Amazon Bedrock. Codex's account/logout takes the Bedrock provider out of config.toml
 * (model_provider, model and the provider's table), after which Codex needs an OpenAI sign-in and its sign-in page has
 * no way back to Bedrock. So with a Bedrock sign-in the engine offers no Log out (src/engines/codex/account.js
 * logOutOf()), the header's Settings menu has no Log out row (media/codex-chrome.js settingsRows()), and Log Out of
 * Codex run anyway says why, asks nothing, sends no account/logout and leaves config.toml as it was, after which the
 * Command Palette leaves it out (src/host/codex-commands.js).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const account = require(path.join(ROOT, 'src', 'engines', 'codex', 'account.js'));
const commandsPart = require(path.join(ROOT, 'chat', 'src', 'host', 'codex-commands.js'));
const chromeHost = require(path.join(ROOT, 'chat', 'src', 'host', 'codex-chrome.js'));
const CH = require(path.join(ROOT, 'chat', 'media', 'codex-chrome.js'));
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'codex', 'index.js'));
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PARTS = ['account', 'settings'].map((n) => path.join(ROOT, 'test', 'fake-codex', `${n}.js`)).join(path.delimiter);

const BEDROCK = { id: 'amazon-bedrock-runtime', name: 'Amazon Bedrock', region: 'us-east-1' };
const read = (st) => ({ read: true, requiresOpenaiAuth: false, account: null, provider: null, ...st });
const why = (on = '') => `Codex uses Amazon Bedrock${on}. Logging out would take its Amazon Bedrock settings out of config.toml, so Log out is not offered.`;

test('logOutOf offers no Log out for an Amazon Bedrock sign-in, and says why', () => {
  const plain = account.logOutOf(read({ account: { type: 'amazonBedrock' }, provider: BEDROCK }), 'Cloud');
  assert.deepEqual(plain, { channel: 'Cloud', read: true, offered: false, why: why() });
  const named = account.logOutOf(read({ account: { type: 'amazonBedrock' }, provider: BEDROCK }), 'Cloud', { named: true });
  assert.deepEqual([named.offered, named.why], [false, why(' on the channel Cloud')], 'the channel is named when there are several');
  const token = account.logOutOf(read({ account: { type: 'amazonBedrock' }, requiresOpenaiAuth: true, authMode: 'personalAccessToken', provider: BEDROCK }), 'Cloud');
  assert.deepEqual([token.offered, token.why], [false, why()], 'not with an OpenAI token kept beside it either: Log out would still take Bedrock out');
  assert.equal(account.logOutOf(read({ account: { type: 'chatgpt' }, requiresOpenaiAuth: true }), 'Work').offered, true, 'a ChatGPT sign-in still has Log out');
  assert.equal(account.logOutOf(read({ account: { type: 'apiKey' }, requiresOpenaiAuth: true }), 'Work').offered, true, 'an API key still has Log out');
  assert.deepEqual(account.viewOf({ state: read({ account: { type: 'amazonBedrock' }, provider: BEDROCK }) }).links, [], 'Account & usage has no Log out link for it');
});

test("the header's Settings menu has no Log out row while Codex uses Amazon Bedrock", () => {
  const rows = (st) => CH.settingsRows(CH.authOf(chromeHost.authForPage(account.signInOf(read(st))))).map((r) => r.id);
  assert.deepEqual(rows({ account: { type: 'amazonBedrock' }, provider: BEDROCK }), ['auth', 'sep', 'settings', 'shortcuts'],
    'Logged in with Amazon Bedrock, then the two rows, and no Log out');
  assert.deepEqual(rows({ account: { type: 'amazonBedrock' }, requiresOpenaiAuth: true, provider: BEDROCK }), ['auth', 'signin', 'sep', 'settings', 'shortcuts'],
    'where Codex also asks for an OpenAI sign-in: Sign in with ChatGPT, still no Log out');
  const ids = (a) => CH.settingsRows(a).map((r) => r.id);
  assert.equal(ids({ read: true, kind: 'amazonBedrock', required: true, openAIAuth: true }).includes('logout'), false, 'nor with an OpenAI sign-in kept beside it');
  assert.equal(ids({ read: true, kind: 'apiKey', required: true }).includes('logout'), true, 'an API key keeps its Log out row');
});

async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
}

test('Log Out of Codex on an Amazon Bedrock channel asks nothing, sends no account/logout and keeps config.toml', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cxbedrocklogout-'));
  const log = path.join(dir, 'requests.jsonl');
  const settingsFile = path.join(dir, 'settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ config: { model_provider: 'amazon-bedrock' } }));
  const home = path.join(dir, 'codex');
  fs.mkdirSync(home);
  const toml = path.join(home, 'config.toml');
  fs.writeFileSync(toml, 'model_provider = "amazon-bedrock"\nmodel = "a-bedrock-model"\n\n[model_providers.amazon-bedrock.aws]\nregion = "us-east-1"\n');
  const tomlBefore = fs.readFileSync(toml, 'utf8');
  const spec = { name: 'Cloud', program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: PARTS, FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: settingsFile,
    CODEX_HOME: home, FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ account: { account: { type: 'amazonBedrock' }, requiresOpenaiAuth: false } }) } };
  const asked = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).method); } catch (_) { return []; } };
  const engine = createEngine({ channels: () => [spec], env: process.env, home: fs.mkdtempSync(path.join(os.tmpdir(), 'cxbedrocklogout-user-')) });
  const questions = [];
  const told = [];
  const contexts = [];
  const registered = new Map();
  const vscode = {
    window: {
      showWarningMessage: async (text) => { questions.push(text); return commandsPart.LOG_OUT; },
      showQuickPick: async () => undefined,
      showInformationMessage: async (t) => { told.push(t); },
      showErrorMessage: async (t) => { told.push(`error: ${t}`); },
    },
    commands: {
      registerCommand: (id, fn) => { registered.set(id, fn); return { dispose() {} }; },
      executeCommand: async (id, key, value) => { if (id === 'setContext') contexts.push([key, value]); },
    },
    Uri: { file: (p) => ({ fsPath: p, path: p }), joinPath: (b, ...p) => ({ fsPath: path.join(b.fsPath, ...p) }) },
  };
  const cmds = commandsPart.createCodexCommands({ vscode, extensionUri: vscode.Uri.file(path.join(ROOT, 'chat')), folder: () => '', front: () => '', tell: (t) => told.push(t),
    conversation: () => null, log: () => {},
    backend: { engines: () => [{ id: 'codex', channels: () => [{ name: 'Cloud' }] }], engine: (id) => (id === 'codex' ? engine : null), engineOf: () => '',
      onDidChangeSessions: () => ({ dispose() {} }) } });
  const subs = cmds.register();
  const key = () => { const k = contexts.filter(([n]) => n === commandsPart.NO_LOG_OUT_KEY); return k.length ? k[k.length - 1][1] : undefined; };
  try {
    const st = await engine.logOutState({});
    assert.deepEqual([st.read, st.offered, st.why], [true, false, why()], 'the engine offers no Log out for the Bedrock channel');
    assert.equal(await registered.get(commandsPart.COMMANDS.signOut)(), false, 'Log Out of Codex does not log out');
    assert.deepEqual([questions.length, asked().includes('account/logout'), fs.readFileSync(toml, 'utf8')], [0, false, tomlBefore],
      'no "Log out?", no account/logout, config.toml as it was');
    assert.equal(told[told.length - 1], why(), 'it says why');
    assert.equal(await until(() => key() === true), true, 'the Command Palette then leaves Log Out of Codex out');
  } finally {
    for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
    try { await engine.dispose(); } catch (_) { /* stopped */ }
  }
});
