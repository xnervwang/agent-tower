// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');
const { createProviderConfig, SECRET_KEY, OUR_WAY } = require('../../src/host/provider-config');

function setup(config = {}, secret, baseEnv = {}) {
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, config);
  if (secret) control.state.secrets.set(SECRET_KEY, secret);
  const restarts = [];
  const lines = [];
  const cfg = createProviderConfig({ vscode, secrets: control.secrets, restart: async (o) => restarts.push(o), log: (l) => lines.push(l), baseEnv });
  return { cfg, control, restarts, lines, vscode };
}

const TODO = { OPENCODE_FLAGS: 'todo' };

test('empty settings add only the todo flag and ask before nothing, as OpenCode itself; settings that are set become the environment OpenCode starts with', async () => {
  const empty = setup();
  await empty.cfg.ready;
  assert.deepStrictEqual(empty.cfg.options(), { binaryPath: '', permissions: false, env: TODO, disabledProviders: [] });
  const conf = require('../../../package.json').contributes.configuration;
  const declared = Object.assign({}, ...[].concat(conf).map((c) => (c && c.properties) || {}))['agentTower.chat.opencode.askPermissions'];
  assert.strictEqual(declared && declared.default, false, 'agentTower.chat.opencode.askPermissions is off by default');
  const s = setup({ 'agentTower.chat.bedrock.profile': 'self', 'agentTower.chat.bedrock.region': 'us-east-1', 'agentTower.chat.opencode.path': '/opt/oc', 'agentTower.chat.opencode.askPermissions': true }, 'k-1');
  await s.cfg.ready;
  assert.deepStrictEqual(s.cfg.options(), { binaryPath: '/opt/oc', permissions: true, env: { ...TODO, AWS_PROFILE: 'self', AWS_REGION: 'us-east-1', AWS_BEARER_TOKEN_BEDROCK: 'k-1' }, disabledProviders: [] });
  assert.deepStrictEqual(s.restarts, [], 'reading the key at activation is no change');
});

test('opencode.environment adds variables under the Bedrock ones; a bad name or value is left out and logged once', async () => {
  const s = setup({ 'agentTower.chat.opencode.environment': { OPENAI_BASE_URL: 'https://x', AWS_PROFILE: 'other', 'bad name': 'v', N: 3 },
    'agentTower.chat.bedrock.profile': 'self' });
  await s.cfg.ready;
  assert.deepStrictEqual(s.cfg.options().env, { OPENAI_BASE_URL: 'https://x', ...TODO, AWS_PROFILE: 'self' });
  s.cfg.options();
  assert.deepStrictEqual(s.lines.filter((l) => /left out/.test(l)), ['opencode.environment: left out bad name, N (names must be letters, digits and _, and values strings)']);
  const off = setup({ 'agentTower.chat.opencode.environment': ['A=1'] });
  await off.cfg.ready;
  assert.deepStrictEqual(off.cfg.options().env, TODO, 'a list is not an object of variables');
});

test('a change of setting or key starts OpenCode again, once per real change, and the key is never logged', async () => {
  const s = setup();
  await s.cfg.ready;
  s.control.setConfig('agentTower.chat.bedrock.profile', 'self');
  s.control.setConfig('agentTower.chat.openCodeNewConversationModel', 'x/y');
  s.control.setConfig('agentTower.chat.bedrock.profile', 'self');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(s.restarts.map((o) => o.env), [{ ...TODO, AWS_PROFILE: 'self' }]);
  await s.control.secrets.store(SECRET_KEY, 'secret-value');
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(s.restarts.at(-1).env.AWS_BEARER_TOKEN_BEDROCK, 'secret-value');
  s.control.setConfig('agentTower.chat.opencode.askPermissions', true);
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(s.restarts.at(-1).permissions, true);
  s.control.setConfig('agentTower.chat.opencode.environment', { EXTRA_TOKEN: 'extra-value' });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(s.restarts.at(-1).env.EXTRA_TOKEN, 'extra-value');
  assert.strictEqual(s.restarts.length, 4);
  assert.ok(!s.lines.join('\n').includes('secret-value'));
  assert.ok(!s.lines.join('\n').includes('extra-value'), 'the log names variables, not their values');
});

test('a key renewed with another of the same length starts OpenCode again with the new one; the same key stored again does not, and neither key is logged', async () => {
  const s = setup({}, 'ABSKold-key-0001');
  await s.cfg.ready;
  await s.control.secrets.store(SECRET_KEY, 'ABSKnew-key-0002');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(s.restarts.map((o) => o.env.AWS_BEARER_TOKEN_BEDROCK), ['ABSKnew-key-0002'], 'a key of the same length is a change');
  await s.control.secrets.store(SECRET_KEY, 'ABSKnew-key-0002');
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(s.restarts.length, 1, 'the same key again is none');
  assert.ok(!/ABSKold|ABSKnew/.test(s.lines.join('\n')), 'neither key is in the log');
});

test('options handed to the backend before the key was read are handed to it again with the key; handed out after the read, they carry it and nothing restarts', async () => {
  /* handOut() is what the window gives the backend; without it, as before, the backend was given options(). */
  const early = setup({ 'agentTower.chat.bedrock.region': 'us-east-1' }, 'ABSKkey-early-0003');
  const earlyOut = early.cfg.handOut || early.cfg.options;
  assert.strictEqual(earlyOut().env.AWS_BEARER_TOKEN_BEDROCK, undefined, 'before the read the options lack the key');
  await early.cfg.ready;
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(early.restarts.map((o) => o.env.AWS_BEARER_TOKEN_BEDROCK), ['ABSKkey-early-0003'], 'once the key is read the backend gets the options again, with it');
  assert.ok(!/ABSKkey/.test(early.lines.join('\n')), 'the key is not logged');

  const later = setup({ 'agentTower.chat.bedrock.region': 'us-east-1' }, 'ABSKkey-later-0004');
  await later.cfg.ready;
  assert.strictEqual((later.cfg.handOut || later.cfg.options)().env.AWS_BEARER_TOKEN_BEDROCK, 'ABSKkey-later-0004', 'handed out after the read, the options carry the key');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(later.restarts, [], 'and nothing restarts');

  const none = setup();
  (none.cfg.handOut || none.cfg.options)();
  await none.cfg.ready;
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(none.restarts, [], 'with no key stored, the read changes nothing that was handed out');
});

test("todoList turns on OpenCode 2's todowrite tool through OPENCODE_FLAGS, merged with the user's own flags", async () => {
  const off = setup({ 'agentTower.chat.todoList': false }, undefined, { OPENCODE_FLAGS: 'machines' });
  await off.cfg.ready;
  assert.deepStrictEqual(off.cfg.options().env, {}, 'off: the inherited flags are left alone');
  const inherited = setup({}, undefined, { OPENCODE_FLAGS: 'machines, sqlite_fts' });
  await inherited.cfg.ready;
  assert.strictEqual(inherited.cfg.options().env.OPENCODE_FLAGS, 'machines,sqlite_fts,todo', 'added to what OpenCode would inherit');
  const own = setup({ 'agentTower.chat.opencode.environment': { OPENCODE_FLAGS: 'artifacts' } }, undefined, { OPENCODE_FLAGS: 'machines' });
  await own.cfg.ready;
  assert.strictEqual(own.cfg.options().env.OPENCODE_FLAGS, 'artifacts,todo', 'the setting wins over the inherited value');
  for (const flags of ['todo', '-todo', 'machines,-todo']) {
    const named = setup({}, undefined, { OPENCODE_FLAGS: flags });
    await named.cfg.ready;
    assert.strictEqual(named.cfg.options().env.OPENCODE_FLAGS, flags, `${flags}: a list naming todo either way is kept`);
  }
  const s = setup();
  await s.cfg.ready;
  s.control.setConfig('agentTower.chat.todoList', false);
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(s.restarts.map((o) => o.env), [{}], 'turning it off starts OpenCode again without the flag');
});

test('setting and clearing the API key', async () => {
  const s = setup();
  s.control.state.inputAnswer = undefined;
  assert.strictEqual(await s.cfg.setApiKey(), false);
  assert.strictEqual(s.control.state.inputs[0].password, true);
  assert.strictEqual(s.control.state.inputs[0].validateInput(' '), 'Enter a key.');
  s.control.state.inputAnswer = '  abc ';
  assert.strictEqual(await s.cfg.setApiKey(), true);
  assert.strictEqual(s.control.state.secrets.get(SECRET_KEY), 'abc');
  await s.cfg.clearApiKey();
  assert.strictEqual(s.control.state.secrets.has(SECRET_KEY), false);
});

test("describe: one sentence for each state, and OpenCode's help with ours when Bedrock is not usable", () => {
  const { cfg } = setup();
  const found = { path: '/x/opencode', version: { text: '1.19.6', major: 1 } };
  assert.deepStrictEqual(cfg.describe({ status: { state: 'listed', models: 179 }, models: new Array(189), found }),
    { level: 'info', text: 'OpenCode 1.19.6 is connected: 189 models, 179 of them on Amazon Bedrock.' });
  assert.deepStrictEqual(cfg.describe({ status: { state: 'unknown' }, models: [], found }),
    { level: 'info', text: 'OpenCode 1.19.6 is installed. Its models show up once you open a conversation.' });
  const failed = cfg.describe({ status: { state: 'authFailed', error: 'AWS default credential chain failed', help: 'H1\nH2' }, models: [1], found });
  assert.deepStrictEqual(failed, { level: 'error', text: 'Amazon Bedrock refused the credentials: AWS default credential chain failed.', detail: `H1\nH2\n${OUR_WAY}` });
  /* Models of other providers only: OpenCode is connected, so no warning; the way to Bedrock is still one click away,
     under a button that does not call it a fault. */
  assert.deepStrictEqual(cfg.describe({ status: { state: 'notListed', help: 'H' }, models: [1, 2], found }),
    { level: 'info', text: 'OpenCode 1.19.6 is connected: 2 models, none of them on Amazon Bedrock.', detail: `H\n${OUR_WAY}`, button: 'Set Up Amazon Bedrock' });
  assert.deepStrictEqual(cfg.describe({ error: new Error('OpenCode was not found. Install it with ...') }), { level: 'error', text: 'OpenCode was not found. Install it with ...' });
});

test('show: a report that names its own button offers that one, and it opens the same dialog', async () => {
  const s = setup();
  s.control.state.answers.push(['connected', 'Set Up Amazon Bedrock']);
  await s.cfg.show({ level: 'info', text: 'OpenCode 2.4.1 is connected: 2 models, none of them on Amazon Bedrock.', detail: 'do this', button: 'Set Up Amazon Bedrock' });
  assert.deepStrictEqual(s.control.state.said.map((x) => [x.kind, x.message, x.buttons]),
    [['info', 'OpenCode 2.4.1 is connected: 2 models, none of them on Amazon Bedrock.', ['Set Up Amazon Bedrock']], ['info', 'OpenCode 2.4.1 is connected: 2 models, none of them on Amazon Bedrock.', []]]);
});

test('show: the fix opens in a dialog on request', async () => {
  const s = setup();
  s.control.state.answers.push(['refused', 'How to fix']);
  await s.cfg.show({ level: 'error', text: 'Amazon Bedrock refused the credentials.', detail: 'do this' });
  assert.deepStrictEqual(s.control.state.said.map((x) => [x.kind, x.message, x.buttons]), [['error', 'Amazon Bedrock refused the credentials.', ['How to fix']], ['info', 'Amazon Bedrock refused the credentials.', []]]);
});

test('the Bedrock help names how OpenCode starts again in the background process, where a reload does not restart it', () => {
  const { bedrockHelp } = require('../../src/opencode');
  for (const major of [1, 2]) {
    const lines = bedrockHelp(major).split('\n');
    assert.strictEqual(lines[lines.length - 1], 'Then OpenCode has to start again with them: if agentTower.chat.runInBackground is off, reload the window; if it is on (the default), opening or reloading a window with changed credential or Region variables lets any running OpenCode turns finish before Agent Tower stops OpenCode, and the next message starts it again. To stop the background process and all its conversations immediately, including OpenCode conversations, run "Agent Tower: Stop Background Conversations", then reopen the conversation to start OpenCode with the new environment.');
    assert.ok(!/Then reload the window so OpenCode starts again/.test(bedrockHelp(major)));
  }
  assert.match(bedrockHelp(2), /"providers": \{ "amazon-bedrock": \{ "settings"/);
  assert.match(bedrockHelp(1), /"provider": \{ "amazon-bedrock": \{ "options"/);
});

test("the handbook quotes the connection test's report without Bedrock models and its button as describe() words them", () => {
  const { cfg } = setup();
  const d = cfg.describe({ status: { state: 'notListed', help: 'H' }, models: [1, 2], found: { version: { text: '<version>' } } });
  const handbook = require('fs').readFileSync(require('path').join(__dirname, '..', '..', '..', 'docs', 'opencode.md'), 'utf8');
  assert.ok(handbook.includes(`\`${d.text.replace(': 2 models', ': N models')}\``), d.text);
  assert.ok(handbook.includes(`**${d.button}**`), d.button);
});
