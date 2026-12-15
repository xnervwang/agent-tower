// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The chat page's mode and effort pickers, and the effort in a reply's figures. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const vm = require('../../src/ui/view-model');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const OPTIONS = () => [
  { id: 'mode', name: 'Session Mode', value: 'build', values: [{ value: 'build', name: 'Build' }, { value: 'plan', name: 'Plan', description: 'Read-only' }] },
  { id: 'effort', name: 'Effort', value: 'default', values: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }, { value: 'default', name: 'Default' }] },
];

function conversation({ options = OPTIONS(), fail = false } = {}) {
  const listeners = new Set();
  let opts = options;
  const c = {
    set: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, setModel: async () => {},
    async setOption(id, value) {
      if (fail) throw new Error('OpenCode refused it');
      c.set.push([id, value]);
      opts = opts.map((o) => (o.id === id ? { ...o, value } : o));
    },
    dispose() {},
  };
  if (options !== null) c.options = () => opts;
  return c;
}

function panelFor(conv) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  return { vscode, panel, chat };
}

const optionsPosted = (panel) => panel.posted.filter((m) => m.type === 'options');

test('the page gets the settings when it loads and each time they change, and a value picked there goes to the conversation', async () => {
  const conv = conversation();
  const { panel, chat } = panelFor(conv);
  assert.match(panel.webview.html, /<select id="mode" class="option" hidden><\/select>/);
  assert.match(panel.webview.html, /<select id="effort" class="option" hidden><\/select>/);
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(optionsPosted(panel)[0].options.map((o) => [o.id, o.value]), [['mode', 'build'], ['effort', 'default']]);

  panel.fromPage({ type: 'setOption', id: 'effort', value: 'low' });
  await settle();
  assert.deepEqual(conv.set, [['effort', 'low']]);
  assert.equal(optionsPosted(panel).pop().options.find((o) => o.id === 'effort').value, 'low');

  panel.fromPage({ type: 'setOption', id: 'effort', value: 'turbo' });
  panel.fromPage({ type: 'setOption', id: 'speed', value: 'fast' });
  await settle();
  assert.equal(conv.set.length, 1, 'values the conversation does not offer are not sent');

  const n = optionsPosted(panel).length;
  conv.fire({ type: 'options', options: [{ id: 'mode', name: 'Mode', value: 'plan', values: [{ value: 'plan', name: 'Plan' }] }] });
  assert.equal(optionsPosted(panel).length, n + 1);
  assert.deepEqual(optionsPosted(panel).pop().options.map((o) => o.id), ['mode']);
  assert.equal(chat.state.items.length, 0, 'an options event draws nothing in the log');
  chat.dispose();
});

test('a refused setting is reported and the page is put back; a conversation without options shows none', async () => {
  const conv = conversation({ fail: true });
  const { vscode, panel, chat } = panelFor(conv);
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.fromPage({ type: 'setOption', id: 'mode', value: 'plan' });
  await settle();
  assert.match(vscode.rec.errors.join('\n'), /refused/);
  assert.equal(optionsPosted(panel).pop().options.find((o) => o.id === 'mode').value, 'build');
  chat.dispose();

  const bare = panelFor(conversation({ options: null }));
  bare.panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(optionsPosted(bare.panel).pop().options, []);
  bare.chat.dispose();
});

test('the figures under a reply name the effort after the model; the default effort is left out', () => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.model', model: { id: 'amazon-bedrock/us.xai.grok-4.7', contextWindow: 500000 } });
  s = vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'amazon-bedrock/us.xai.grok-4.7', effort: 'high' },
    { type: 'userMessage', text: 'hi', at: 1000 },
    { type: 'text', delta: 'hello' },
    { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 3000 },
    { type: 'turnStart', turnId: 't2', at: 4000, modelId: 'amazon-bedrock/us.xai.grok-4.7' },
    { type: 'turnEnd', turnId: 't2', reason: 'endTurn', at: 6000 },
  ], s, 5);
  const figures = s.items.filter((it) => it.kind === 'figures');
  assert.equal(figures[0].text, '2s · grok-4.7 (US) high');
  assert.equal(figures[0].effort, 'high');
  assert.equal(figures[1].text, '2s · grok-4.7 (US)');
});

test('a turn the agent began itself is announced; a retry shows until its attempt starts', () => {
  let s = vm.reduce(vm.initialState(), { type: 'turnStart', turnId: 'o1', at: 10, unsolicited: true });
  assert.equal(s.status, 'working');
  assert.equal(s.items[0].kind, 'notice');
  assert.match(s.items[0].text, /started this turn on its own, for a background subagent or command/);
  s = vm.reduce(s, { type: 'retry', attempt: 2, waitMs: 2000, error: { kind: 'throttled', message: 'slow down' }, at: 20 });
  assert.deepEqual(s.retry, { attempt: 2, waitMs: 2000, error: 'Throttled: slow down', at: 20 });
  assert.equal(vm.head(s).retry.attempt, 2);
  s = vm.reduce(s, { type: 'retry', attempt: 0, at: 22 });
  assert.equal(s.retry, null);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 'o1', reason: 'endTurn', at: 30 });
  assert.equal(s.status, 'idle');
  assert.ok(!s.items.some((it) => it.kind === 'user'));
});

test("Codex's Full access asks first in the words of Codex's panel; Cancel leaves the mode as it was", async () => {
  const modes = () => [{ id: 'mode', name: 'Mode', value: 'ask', values: [{ value: 'ask', name: 'Ask for approval' }, { value: 'auto-review', name: 'Approve for me' },
    { value: 'full-access', name: 'Full access' }] }];
  const pick = async (answer, value) => {
    const conv = Object.assign(conversation({ options: modes() }), { engine: 'codex' });
    const vscode = createFakeVscode({ warning: answer });
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
    panel.fromPage({ type: 'ready' });
    await settle();
    panel.fromPage({ type: 'setOption', id: 'mode', value });
    await settle();
    chat.dispose();
    return { conv, vscode, panel };
  };
  const cancelled = await pick(undefined, 'full-access');
  const DETAIL = 'Codex will be able to run commands, use the internet, and create and edit files anywhere on this computer without your permission. This includes but is not limited to:\n\n'
    + 'Files and folders: Read, create, modify, upload, or delete files anywhere on this computer\n'
    + 'Terminal commands: Run commands, install software, and change system settings\n'
    + 'Internet and connected apps: Access websites, send data, and use enabled plugins';
  assert.deepEqual(cancelled.vscode.rec.warnings, [['Turn on Full Access?', { modal: true, detail: DETAIL }, 'Confirm']]);
  assert.deepEqual(cancelled.conv.set, []);
  assert.equal(optionsPosted(cancelled.panel).pop().options[0].value, 'ask', 'the page is put back on the mode it had');
  const confirmed = await pick('Confirm', 'full-access');
  assert.deepEqual(confirmed.conv.set, [['mode', 'full-access']]);
  const other = await pick(undefined, 'auto-review');
  assert.deepEqual([other.vscode.rec.warnings, other.conv.set], [[], [['mode', 'auto-review']]], 'the other modes go without asking');
});

test("Codex's Full access for a Cyber model has its own title and warning, and a mode Codex did not take says Could not update permissions", async () => {
  const modes = () => [{ id: 'mode', name: 'Mode', value: 'ask', values: [{ value: 'ask', name: 'Ask for approval' }, { value: 'full-access', name: 'Full access' }] }];
  const run = async ({ model, fail, answer }) => {
    const conv = Object.assign(conversation({ options: modes(), fail }), { engine: 'codex', getModel: () => ({ id: model }) });
    const vscode = createFakeVscode({ warning: answer });
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
    panel.fromPage({ type: 'ready' });
    await settle();
    panel.fromPage({ type: 'setOption', id: 'mode', value: 'full-access' });
    await settle(60);
    chat.dispose();
    return vscode.rec;
  };
  const cyber = await run({ model: 'gpt-5.5-cyber', answer: undefined });
  assert.equal(cyber.warnings[0][0], 'Enable Full Access for Cyber model?');
  assert.match(cyber.warnings[0][1].detail, /^Cyber models carry a higher risk of dangerous actions\. Ensure proper safeguards are in place before granting full access\.\n\nCodex will be able to run commands/);
  assert.equal((await run({ model: 'gpt-5.5', answer: undefined })).warnings[0][0], 'Turn on Full Access?');
  const failed = await run({ model: 'gpt-5.5', fail: true, answer: 'Confirm' });
  assert.deepEqual(failed.errors, ['Could not update permissions']);
});
