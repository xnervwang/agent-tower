// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Log Out of Codex only where it is offered (src/engines/codex/account.js logOutOf(), as Codex's page enables its Log
 * out: an OpenAI sign-in while the model provider needs one; Codex's page also has it for Amazon Bedrock, which is left
 * out here): against the Codex engine and the stand-in app-server, a channel whose model provider takes no OpenAI
 * sign-in, or that uses Amazon Bedrock, is never asked account/logout, its config.toml stays as it was and the Command
 * Palette leaves the command out; a ChatGPT sign-in still logs out after "Log out?" (chat/src/host/codex-commands.js).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const account = require(path.join(ROOT, 'src', 'engines', 'codex', 'account.js'));
const commandsPart = require(path.join(ROOT, 'chat', 'src', 'host', 'codex-commands.js'));
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'codex', 'index.js'));
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PARTS = ['account', 'settings'].map((n) => path.join(ROOT, 'test', 'fake-codex', `${n}.js`)).join(path.delimiter);

const read = (st) => ({ read: true, requiresOpenaiAuth: false, account: null, provider: null, ...st });

test('logOutOf offers Log out as Codex\'s page enables it, except for Amazon Bedrock', () => {
  const of = (st) => account.logOutOf(read(st), 'Work');
  assert.equal(of({ account: { type: 'chatgpt' }, requiresOpenaiAuth: true }).offered, true, 'a ChatGPT sign-in');
  assert.equal(of({ account: { type: 'apiKey' }, requiresOpenaiAuth: true }).offered, true, 'an API key');
  assert.equal(of({ account: { type: 'amazonBedrock' } }).offered, false, 'not an Amazon Bedrock sign-in: Codex\'s Log out takes the Bedrock provider out of config.toml');
  const vertex = of({ account: { type: 'gcp' } });
  assert.deepEqual([vertex.offered, vertex.why], [false, 'Codex uses Google Cloud Vertex AI, which takes no OpenAI sign-in, so there is nothing to log out of.']);
  const own = of({ provider: { id: 'ollama', name: 'Ollama', region: '' } });
  assert.deepEqual([own.offered, own.why], [false, 'Codex uses Ollama, which takes no OpenAI sign-in, so there is nothing to log out of.']);
  const out = account.logOutOf(read({ requiresOpenaiAuth: true }), 'Work', { named: true });
  assert.deepEqual([out.offered, out.why], [false, 'Codex is not signed in on the channel Work.']);
  assert.deepEqual(account.logOutOf({ read: false }, 'Work'), { channel: 'Work', read: false, offered: null, why: '' }, 'not known before a reading');
  assert.deepEqual(account.viewOf({ state: read({ account: { type: 'apiKey' } }) }).links, [], 'Account & usage has no Log out where the page offers none');
  assert.deepEqual(account.viewOf({ state: read({ account: { type: 'apiKey' }, requiresOpenaiAuth: true }) }).links.map((l) => l.label), ['Log out']);
});

test('package.json leaves Log Out of Codex out of the Command Palette while the key says so', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const entry = pkg.contributes.menus.commandPalette.find((e) => e.command === commandsPart.COMMANDS.signOut);
  assert.equal(entry.when, `!${commandsPart.NO_LOG_OUT_KEY} && isWorkspaceTrusted`);
});

/* A channel of the stand-in with account `acct` and config `config`, its requests logged, its config.toml in its own home. */
function channel(name, acct, config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logoutcx-'));
  const log = path.join(dir, 'requests.jsonl');
  const settings = path.join(dir, 'settings.json');
  fs.writeFileSync(settings, JSON.stringify({ config }));
  const home = path.join(dir, 'codex');
  fs.mkdirSync(home);
  const toml = path.join(home, 'config.toml');
  fs.writeFileSync(toml, `model_provider = "${config.model_provider || 'openai'}"\n`);
  return {
    spec: { name, program: process.execPath, args: [FAKE], env: { FAKE_CODEX_EXTRA: PARTS, FAKE_CODEX_LOG: log, FAKE_CODEX_SETTINGS_FILE: settings, CODEX_HOME: home,
      FAKE_CODEX_ACCOUNT_STATE: JSON.stringify({ account: acct }) } },
    asked: () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).method); } catch (_) { return []; } },
    toml: () => fs.readFileSync(toml, 'utf8'),
  };
}

async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
}

test('Log Out of Codex: a provider that takes no OpenAI sign-in and Amazon Bedrock are not logged out; ChatGPT is', async () => {
  const own = channel('Local', { account: null, requiresOpenaiAuth: false }, { model_provider: 'ollama', model_providers: { ollama: { name: 'Ollama' } } });
  const chatgpt = channel('Work', { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'plus' }, requiresOpenaiAuth: true }, {});
  const bedrock = channel('Cloud', { account: { type: 'amazonBedrock' }, requiresOpenaiAuth: false }, { model_provider: 'amazon-bedrock' });
  let specs = [own.spec];
  const engine = createEngine({ channels: () => specs, env: process.env, home: fs.mkdtempSync(path.join(os.tmpdir(), 'logoutcx-user-')) });
  const asked = [];
  const told = [];
  const contexts = [];
  let answer;
  const registered = new Map();
  const vscode = {
    window: {
      showWarningMessage: async (text, opts) => { asked.push({ text, detail: opts && opts.detail }); return answer; },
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
    backend: { engines: () => [{ id: 'codex', channels: () => specs.map((s) => ({ name: s.name })) }], engine: (id) => (id === 'codex' ? engine : null), engineOf: () => '',
      onDidChangeSessions: () => ({ dispose() {} }) } });
  const subs = cmds.register();
  const signOut = registered.get(commandsPart.COMMANDS.signOut);
  const key = () => { const k = contexts.filter(([n]) => n === commandsPart.NO_LOG_OUT_KEY); return k.length ? k[k.length - 1][1] : undefined; };
  try {
    assert.deepEqual(await engine.logOutChannels(), [{ channel: 'Local', read: false, offered: null, why: '' }], 'nothing is known before Codex is read');
    assert.notEqual(key(), true, 'before a reading the Command Palette offers the command, as before');
    const tomlBefore = own.toml();
    answer = commandsPart.LOG_OUT;
    assert.equal(await signOut(), false, 'with a provider that takes no OpenAI sign-in it does not log out');
    assert.deepEqual([asked.length, own.asked().includes('account/logout'), own.toml()], [0, false, tomlBefore], 'no "Log out?", no account/logout, config.toml as it was');
    assert.equal(told[told.length - 1], 'Codex uses Ollama, which takes no OpenAI sign-in, so there is nothing to log out of.');
    assert.equal(await until(() => key() === true), true, 'the Command Palette then leaves Log Out of Codex out');

    /* Two channels: each is judged by its own sign-in, and the command is offered while one can log out. */
    specs = [own.spec, chatgpt.spec];
    engine.channelsChanged && engine.channelsChanged(['Work']);
    assert.equal(await signOut({ channel: 'Local' }), false, 'the channel of the provider still does not log out');
    assert.equal(told[told.length - 1], 'Codex uses Ollama on the channel Local, which takes no OpenAI sign-in, so there is nothing to log out of.');
    assert.equal((await engine.logOutState({ channel: 'Work' })).offered, true, 'the ChatGPT channel can log out');
    assert.deepEqual((await engine.logOutChannels()).map((c) => [c.channel, c.offered]), [['Local', false], ['Work', true]]);
    assert.equal(await until(() => key() === false), true, 'with a channel that can log out the command is offered again');
    assert.equal(await signOut({ channel: 'Work' }), true, 'the ChatGPT channel logs out after "Log out?"');
    assert.deepEqual([asked[asked.length - 1].text, chatgpt.asked().includes('account/logout'), own.asked().includes('account/logout')], ['Log out?', true, false]);
    /* Codex tells the window the sign-in ended (account/updated with no auth mode): no channel is signed in to log out of now. */
    assert.equal(await until(() => key() === true), true, 'once that channel has logged out the command is left out again');

    /* An Amazon Bedrock sign-in, which Codex's page logs out of, taking the Bedrock provider out of config.toml. */
    specs = [bedrock.spec];
    engine.channelsChanged && engine.channelsChanged(['Local', 'Work', 'Cloud']);
    const before = asked.length;
    const bedrockToml = bedrock.toml();
    assert.equal(await signOut(), false, 'an Amazon Bedrock sign-in does not log out');
    assert.deepEqual([asked.length, bedrock.asked().includes('account/logout'), bedrock.toml()], [before, false, bedrockToml], 'no "Log out?", no account/logout, config.toml as it was');
    assert.equal(told[told.length - 1], 'Codex uses Amazon Bedrock. Logging out would take its Amazon Bedrock settings out of config.toml, so Log out is not offered.');
  } finally {
    for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
    try { await engine.dispose(); } catch (_) { /* stopped */ }
  }
});
