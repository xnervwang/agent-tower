// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: a message typed in an OpenCode conversation just before the
 * window closes, before the window's record of typed messages has written it to the global state
 * (src/host/prompt-recall.js FLUSH_MS), is in the next window's list for Up, when the global state takes no more writes
 * as the window closes, as VS Code's does; and a closing window whose global state did take it adds it once.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-recall-closing-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
/* No agent program is found, so no real Claude Code or Codex runs; OpenCode's own prompt history is in the test's home. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-recall-closing-path-'));
process.env.XDG_STATE_HOME = path.join(HOME, 'state');
const { KEYS } = require('../../src/host/prompt-recall');
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { if (v === undefined) memo.delete(k); else memo.set(k, v); }, keys: () => [...memo.keys()] },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const readDb = () => { try { return JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8')); } catch (_) { return { sessions: {} }; } };

let opened = [];
let api = null;
let provider = null;
function start() {
  api = extension.activate(context);
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  provider = control.state.editors['agentTower.chat.chat'].provider;
}
/* New OpenCode Conversation and its page. */
async function newOne() {
  const from = opened.length;
  await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
  assert.strictEqual(opened.length, from + 1, 'one conversation is started');
  const id = opened[from].slice('agenttowerchat-session:/'.length).split('/')[0];
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  await until(() => panel.webview.posted.some((m) => m && m.type === 'models' && Array.isArray(m.models) && m.models.length));
  return { id, panel };
}
/* Sends `text` from the page of `c`, and waits for the window's record of typed messages to have it. */
async function sendOn(c, text) {
  c.panel.fromPage({ type: 'send', text });
  assert.ok(await until(() => (readDb().sessions[c.id] || { events: [] }).events.some((e) => e.type === 'userMessage' && e.text === text)), `${text} was sent`);
  assert.ok(await until(async () => (await api.test.prompts('opencode')).includes(text)), `${text} is in the window's list`);
}
/* As in VS Code, which calls deactivate() once it has stopped taking the extension's writes to its global state: what
   is written to it from then on is gone in the next window. */
async function closeLosingWrites() {
  const stored = new Map(memo);
  await extension.deactivate();
  memo.clear();
  for (const [k, v] of stored) memo.set(k, v);
}

test('a message typed just before the window closes is in the next window\'s list for Up, though the global state took no write as it closed', async () => {
  control.state.config['agentTower.chat.engine'] = 'opencode';
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  start();
  const a = await newOne();
  await sendOn(a, 'Say: written a while ago');
  assert.strictEqual(typeof await api.test.flushPrompts(), 'number');
  await sendOn(a, 'Say: typed just before closing');
  assert.ok(!(memo.get(KEYS.opencode) || []).includes('Say: typed just before closing'), 'the global state does not have it yet');
  await closeLosingWrites();
  assert.deepStrictEqual(memo.get(KEYS.opencode), ['Say: written a while ago'], 'the next window\'s global state has only the message written before');
  start();
  assert.deepStrictEqual(await api.test.prompts('opencode'), ['Say: written a while ago', 'Say: typed just before closing'], 'the next window\'s list has it, last');
  assert.deepStrictEqual(memo.get(KEYS.opencode), ['Say: written a while ago', 'Say: typed just before closing'], 'and its global state');
});

test('a message typed just before the window closes, whose write the global state took, is in the next window\'s list once', async () => {
  const b = await newOne();
  await sendOn(b, 'Say: closing once more');
  await extension.deactivate();
  start();
  const list = await api.test.prompts('opencode');
  assert.deepStrictEqual(list.filter((t) => t === 'Say: closing once more'), ['Say: closing once more'], 'once');
  assert.strictEqual(list.at(-1), 'Say: closing once more', 'last');
});
