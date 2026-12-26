// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend, whose sessions offer efforts (AGENT_TOWER_CHAT_FAKE_DEMO):
 * what a new OpenCode conversation starts with, as OpenCode's own interface starts a new session.
 *
 *   the model and effort picked last on a page   a new conversation starts on the model picked last in an OpenCode
 *                                                page's model menu, at the effort last picked with that model
 *   a model picked again                          takes the effort last picked with it
 *   a conversation opened again before its first message   keeps the model picked on its page, whatever was picked
 *                                                in another conversation since
 *   agentTower.chat.model                         follows a pick on a page while it names an OpenCode model, in the
 *                                                settings that set it; left alone while it names another agent's
 *   Choose Model for New Conversations            an OpenCode model it picks is first in Recent models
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-oc-last-pick-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
/* No agent program is found, so no real Claude Code or Codex runs. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'at-oc-last-pick-path-'));
const { RECENT_KEYS } = require('../../src/host/recent-models');
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { if (v === undefined) memo.delete(k); else memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const SMALL = 'fake/fake-small';
const LARGE = 'fake/fake-large';
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const readDb = () => { try { return JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8')); } catch (_) { return { sessions: {} }; } };
const modelOf = (id) => (readDb().sessions[id] || {}).model;
const asked = () => control.state.picks.filter((p) => p.opts && p.opts.title === 'Choose a model').length;
const modelWrites = () => control.state.configWrites.filter((w) => w[0] === 'agentTower.chat.model');
/* The effort a page was last told the conversation is at. */
const effortShown = (panel) => {
  const o = [...panel.webview.posted].reverse().find((m) => m && m.type === 'options' && Array.isArray(m.options) && m.options.some((x) => x.id === 'effort'));
  return o ? o.options.find((x) => x.id === 'effort').value : '';
};

let opened = [];
let provider = null;
function start() {
  extension.activate(context);
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  provider = control.state.editors['agentTower.chat.chat'].provider;
}
/* The page of conversation `id`, once it has the model list. */
async function page(id) {
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  await until(() => panel.webview.posted.some((m) => m && m.type === 'models' && Array.isArray(m.models) && m.models.length));
  return panel;
}
/* New OpenCode Conversation, and its page. */
async function newOne() {
  const from = opened.length;
  await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
  assert.strictEqual(opened.length, from + 1, 'one conversation is started');
  const id = opened[from].slice('agenttowerchat-session:/'.length).split('/')[0];
  return { id, panel: await page(id) };
}
async function sendOn(c, text) {
  c.panel.fromPage({ type: 'send', text });
  assert.ok(await until(() => (readDb().sessions[c.id] || { events: [] }).events.some((e) => e.type === 'userMessage' && e.text === text)), `${text} was sent`);
}
const pickOn = async (c, model) => { c.panel.fromPage({ type: 'setModel', id: model }); assert.ok(await until(() => modelOf(c.id) === model), `${model} is set`); };
const effortOn = async (c, value) => { c.panel.fromPage({ type: 'setOption', id: 'effort', value }); assert.ok(await until(() => effortShown(c.panel) === value), `the effort ${value} is set`); };
const never = () => { throw new Error('must not ask'); };

test('a new OpenCode conversation starts on the model and effort picked last on a page', async () => {
  control.state.config['agentTower.chat.engine'] = 'auto';
  delete control.state.config['agentTower.chat.model'];
  start();
  control.state.pickAnswer = (list) => list.find((i) => i.model && i.description === LARGE);
  const first = await newOne();
  await sendOn(first, 'one');
  assert.strictEqual(asked(), 1, 'with nothing picked yet, the first message asks for a model');
  await effortOn(first, 'low');
  await pickOn(first, SMALL);
  await effortOn(first, 'high');
  control.state.pickAnswer = never;
  const next = await newOne();
  assert.strictEqual(asked(), 1, 'the next one does not ask');
  assert.strictEqual(modelOf(next.id), SMALL, 'it starts on the model picked last on a page');
  assert.ok(await until(() => effortShown(next.panel) === 'high'), 'at the effort last picked with that model');
  assert.deepStrictEqual(modelWrites(), [], 'agentTower.chat.model, empty, is left alone');

  /* The same page picks the other model again: the effort last picked with it comes back, and then this model's. */
  await pickOn(next, LARGE);
  assert.ok(await until(() => effortShown(next.panel) === 'low'), 'a model picked again takes the effort last picked with it');
  await pickOn(next, SMALL);
  assert.ok(await until(() => effortShown(next.panel) === 'high'), 'and so does the model picked before');
});

test('a conversation opened again before its first message keeps the model picked on its page', async () => {
  control.state.pickAnswer = never;
  const third = await newOne();
  await pickOn(third, SMALL);
  const fourth = await newOne();
  await pickOn(fourth, LARGE);
  /* The window reloads. */
  extension.deactivate();
  opened = [];
  start();
  await page(third.id);
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(modelOf(third.id), SMALL, 'it is not moved to the model picked last in another conversation');
});

test('agentTower.chat.model follows a pick on a page while it names an OpenCode model', async () => {
  control.state.pickAnswer = never;
  control.state.config['agentTower.chat.model'] = LARGE;
  const c = await newOne();
  assert.strictEqual(modelOf(c.id), LARGE, 'the setting names the model a new conversation starts on');
  const from = modelWrites().length;
  await pickOn(c, SMALL);
  assert.ok(await until(() => modelWrites().length > from), 'the setting is written');
  assert.deepStrictEqual(modelWrites().slice(from), [['agentTower.chat.model', SMALL, vscode.ConfigurationTarget.Global]], 'in the user settings, where it was set');

  delete control.state.config['agentTower.chat.model'];
  control.state.workspaceConfig['agentTower.chat.model'] = SMALL;
  const w = await newOne();
  const fromW = modelWrites().length;
  await pickOn(w, LARGE);
  assert.ok(await until(() => modelWrites().length > fromW));
  assert.deepStrictEqual(modelWrites().slice(fromW), [['agentTower.chat.model', LARGE, vscode.ConfigurationTarget.Workspace]], 'in the workspace settings, where it was set there');
  delete control.state.workspaceConfig['agentTower.chat.model'];

  control.state.config['agentTower.chat.model'] = 'claude/sonnet';
  const other = await newOne();
  const fromO = modelWrites().length;
  await pickOn(other, modelOf(other.id) === SMALL ? LARGE : SMALL);
  await new Promise((r) => setTimeout(r, 300));
  assert.deepStrictEqual(modelWrites().slice(fromO), [], 'naming another agent\'s model, it is left alone');
  delete control.state.config['agentTower.chat.model'];
});

test('an OpenCode model Choose Model for New Conversations picks is first in Recent models', async () => {
  control.state.config['agentTower.chat.engine'] = 'auto';
  delete control.state.config['agentTower.chat.model'];
  const picked = (memo.get(RECENT_KEYS.opencode) || [])[0];
  const other = picked && picked.model === SMALL ? LARGE : SMALL;
  control.state.pickAnswer = (list) => list.find((i) => i.model && i.description === other);
  await control.state.handlers['agentTower.chat.chooseModel']();
  assert.strictEqual(((memo.get(RECENT_KEYS.opencode) || [])[0] || {}).model, other, 'the model picked is first in Recent models');
  delete control.state.config['agentTower.chat.model'];
  control.state.pickAnswer = never;
  const c = await newOne();
  assert.strictEqual(modelOf(c.id), other, 'and a new conversation starts on it once the setting is empty');
});
