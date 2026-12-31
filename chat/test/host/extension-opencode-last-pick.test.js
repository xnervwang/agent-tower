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
 *   the settings of new OpenCode conversations    a model and effort set there are what each new conversation starts
 *                                                with, the workspace's before the user's; a pick on a page writes
 *                                                neither and is not the last one used; one OpenCode no longer lists
 *                                                gives way to the last one used, and the page says so
 *   Choose Model for New Conversations            sets the model of new OpenCode conversations
 *   the settings as a pick is made                decide whether it is the last one used, though it is kept a moment
 *                                                later (src/host/recent-models.js PICK_QUIET_MS)
 *   a pick still waiting as the window closes     is kept, in Recent models and as the last one used, by the time
 *                                                deactivate() is done; when the global state no longer takes writes
 *                                                then, as VS Code's does, the next window puts it into Recent models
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
const { RECENT_KEYS, EFFORTS_KEY, settleRecentPicks } = require('../../src/host/recent-models');
const { KEPT_FILE } = require('../../../src/engines/start-choice');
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
/* The OpenCode model kept as the last one used, which new OpenCode conversations start on (src/engines/start-choice.js). */
const lastUsed = () => { try { return JSON.parse(fs.readFileSync(path.join(HOME, KEPT_FILE), 'utf8')).opencode.model || ''; } catch (_) { return ''; } };
/* The effort kept there as the one last used with `model`. */
const lastEffortOf = (model) => { try { return JSON.parse(fs.readFileSync(path.join(HOME, KEPT_FILE), 'utf8')).opencode.efforts[model] || ''; } catch (_) { return ''; } };
/* The first entry of Recent models. */
const firstRecent = () => (memo.get(RECENT_KEYS.opencode) || [])[0] || {};
const asked = () => control.state.picks.filter((p) => p.opts && p.opts.title === 'Choose a model').length;
const OC_MODEL = 'agentTower.chat.openCodeNewConversationModel';
const OC_EFFORT = 'agentTower.chat.openCodeNewConversationEffort';
const modelWrites = () => control.state.configWrites.filter((w) => /NewConversation(Model|Effort)$|\.model$/.test(w[0]) && w[1] !== undefined);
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
  assert.deepStrictEqual(modelWrites(), [], 'no setting is written');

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
  /* A page's pick becomes the last one used once nothing else has been picked for a moment (src/host/recent-models.js
     PICK_QUIET_MS), which is waited for here: the model picked last in another conversation is then this one, and the
     next test, which sets the setting of new conversations, finds it kept before the setting was set. */
  assert.ok(await until(() => lastUsed() === LARGE), 'the pick is kept as the last one used');
  /* The window reloads. */
  extension.deactivate();
  opened = [];
  start();
  await page(third.id);
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(modelOf(third.id), SMALL, 'it is not moved to the model picked last in another conversation');
});

test('a model and effort set for new OpenCode conversations are what each starts with; a pick on a page is that conversation\'s alone', async () => {
  control.state.pickAnswer = never;
  control.state.config[OC_MODEL] = LARGE;
  control.state.config[OC_EFFORT] = 'low';
  const c = await newOne();
  assert.strictEqual(modelOf(c.id), LARGE, 'the model set');
  assert.ok(await until(() => effortShown(c.panel) === 'low'), 'at the effort set');
  await pickOn(c, SMALL);
  await effortOn(c, 'high');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepStrictEqual(modelWrites(), [], 'a pick on a page writes no setting');
  const next = await newOne();
  assert.strictEqual(modelOf(next.id), LARGE, 'the next new conversation starts on the model set, not the one picked');
  assert.ok(await until(() => effortShown(next.panel) === 'low'), 'at the effort set');

  control.state.workspaceConfig[OC_MODEL] = SMALL;
  const w = await newOne();
  assert.strictEqual(modelOf(w.id), SMALL, 'the workspace\'s value, where it sets one');
  delete control.state.workspaceConfig[OC_MODEL];

  /* One OpenCode no longer lists: the model used last, the previous test's last pick, which the pick of SMALL made
     while the setting was set did not change. */
  control.state.config[OC_MODEL] = 'gone/model';
  delete control.state.config[OC_EFFORT];
  const gone = await newOne();
  assert.strictEqual(modelOf(gone.id), LARGE, 'the model used last before the setting was set');
  assert.ok(await until(() => JSON.stringify(gone.panel.webview.posted).includes("doesn't list the model set for new conversations, gone/model")),
    'its page says why the model set was passed over');
  delete control.state.config[OC_MODEL];
});

test('Choose Model for New Conversations sets the model of new OpenCode conversations', async () => {
  control.state.config['agentTower.chat.engine'] = 'auto';
  const recent = () => ((memo.get(RECENT_KEYS.opencode) || [])[0] || {}).model;
  const before = recent();
  const other = before === SMALL ? LARGE : SMALL;
  control.state.pickAnswer = (list) => list.find((i) => i.model && i.description === other);
  await control.state.handlers['agentTower.chat.chooseModel']();
  assert.deepStrictEqual(modelWrites().at(-1), [OC_MODEL, other, vscode.ConfigurationTarget.Global], 'in the user settings');
  assert.strictEqual(recent(), before, 'Recent models is left as it was: the command uses no model');
  control.state.pickAnswer = never;
  const c = await newOne();
  assert.strictEqual(modelOf(c.id), other, 'a new conversation starts on it');
  delete control.state.config[OC_MODEL];
});

test('Set as default for new conversations writes the model and effort of the page into the settings of new OpenCode conversations', async () => {
  control.state.pickAnswer = never;
  const c = await newOne();
  await pickOn(c, LARGE);
  await effortOn(c, 'high');
  const from = control.state.configWrites.length;
  c.panel.fromPage({ type: 'setNewDefault' });
  assert.ok(await until(() => control.state.configWrites.length >= from + 2), 'both are written');
  const G = vscode.ConfigurationTarget.Global;
  assert.deepStrictEqual(control.state.configWrites.slice(from, from + 2), [[OC_MODEL, LARGE, G], [OC_EFFORT, 'high', G]], 'in the user settings, where neither is set');
  assert.ok(await until(() => JSON.stringify(c.panel.webview.posted).includes(`New OpenCode conversations start on ${LARGE}, effort high`)), 'the page says what new conversations start with');
  const next = await newOne();
  assert.strictEqual(modelOf(next.id), LARGE);
  assert.ok(await until(() => effortShown(next.panel) === 'high'), 'and the next one starts so');
  control.state.workspaceConfig[OC_MODEL] = LARGE;
  const w = await newOne();
  await pickOn(w, SMALL);
  const fromW = control.state.configWrites.length;
  w.panel.fromPage({ type: 'setNewDefault' });
  assert.ok(await until(() => control.state.configWrites.length >= fromW + 2));
  assert.deepStrictEqual(control.state.configWrites[fromW], [OC_MODEL, SMALL, vscode.ConfigurationTarget.Workspace], 'where the workspace sets one, the workspace\'s');
  delete control.state.workspaceConfig[OC_MODEL];
  delete control.state.config[OC_MODEL];
  delete control.state.config[OC_EFFORT];
});

/* A row of Recent models picked on the page of `c`: `model` with `effort`, one pick. The fake backend's setModel writes
   the model at once, and the page takes the pick (src/host/recent-models.js picked()) as soon as setModel is done, so the
   pick has been made once the model is written. */
const rowOn = async (c, model, effort) => {
  c.panel.fromPage({ type: 'setModel', id: model, effort });
  assert.ok(await until(() => modelOf(c.id) === model), `${model} is set`);
};
/* The other of the two models. */
const otherThan = (model) => (model === SMALL ? LARGE : SMALL);
const otherEffort = (effort) => (effort === 'high' ? 'low' : 'high');

/* Once the pick of `model` with `effort` on the page of `c` has been kept (src/host/recent-models.js PICK_QUIET_MS): the
   page is told the entries then, among the messages posted to it after the first `from`. */
const keptOn = (c, from, model, effort) => until(() => c.panel.webview.posted.slice(from).some((m) => m && m.type === 'recentModels'
  && Array.isArray(m.entries) && m.entries[0] && m.entries[0].model === model && m.entries[0].effort === effort));

test('a pick on a page made while the settings of new conversations are empty is the last one used, though they are set before it is kept', async () => {
  control.state.pickAnswer = never;
  await settleRecentPicks();
  const a = await newOne();
  const aModel = otherThan(lastUsed());
  const aEffort = otherEffort(lastEffortOf(aModel));
  const aFrom = a.panel.webview.posted.length;
  await rowOn(a, aModel, aEffort);
  control.state.config[OC_MODEL] = LARGE;
  control.state.config[OC_EFFORT] = 'low';
  try {
    assert.ok(await keptOn(a, aFrom, aModel, aEffort), 'the pick is kept');
    assert.strictEqual(lastUsed(), aModel, 'picked while the model setting was empty, it is the model used last');
    assert.strictEqual(lastEffortOf(aModel), aEffort, 'and its effort the one used last with it');
  } finally {
    delete control.state.config[OC_MODEL];
    delete control.state.config[OC_EFFORT];
  }
});

test('a pick on a page made while the settings of new conversations are set is not the last one used, though they are emptied before it is kept', async () => {
  control.state.pickAnswer = never;
  await settleRecentPicks();
  const was = lastUsed();
  const empty = () => { delete control.state.config[OC_MODEL]; delete control.state.config[OC_EFFORT]; };
  control.state.config[OC_MODEL] = was;
  control.state.config[OC_EFFORT] = 'low';
  try {
    const b = await newOne();
    const bModel = otherThan(was);
    const effortBefore = lastEffortOf(bModel);
    const bEffort = otherEffort(effortBefore);
    const bFrom = b.panel.webview.posted.length;
    await rowOn(b, bModel, bEffort);
    empty();
    assert.ok(await keptOn(b, bFrom, bModel, bEffort), 'the pick is kept');
    assert.strictEqual(lastUsed(), was, 'picked while the model setting was set, it is not the model used last');
    assert.strictEqual(lastEffortOf(bModel), effortBefore, 'nor its effort the one used last with it');
  } finally {
    empty();
  }
});

test('a pick still waiting as the window closes is kept by the time deactivate is done', async () => {
  control.state.pickAnswer = never;
  await settleRecentPicks();
  const c = await newOne();
  const model = otherThan(lastUsed());
  const first = firstRecent();
  const effort = otherEffort(first.model === model ? first.effort : lastEffortOf(model));
  await rowOn(c, model, effort);
  /* The window closes before PICK_QUIET_MS has passed with nothing else picked; the pages are not closed first. */
  await extension.deactivate();
  assert.strictEqual(lastUsed(), model, 'the model picked is the one used last');
  assert.strictEqual(lastEffortOf(model), effort, 'with the effort picked');
  assert.deepStrictEqual({ model: firstRecent().model, effort: firstRecent().effort }, { model, effort }, 'and first in Recent models');
});

test('a pick still waiting as the window closes, when the global state no longer takes writes then, is first in Recent models in the next window', async () => {
  start();
  control.state.pickAnswer = never;
  await settleRecentPicks();
  const c = await newOne();
  const model = otherThan(lastUsed());
  const first = firstRecent();
  const effort = otherEffort(first.model === model ? first.effort : lastEffortOf(model));
  await rowOn(c, model, effort);
  /* As in VS Code, which calls deactivate() once it has stopped taking the extension's writes to its global state: what
     is written to it from then on is gone in the next window. */
  const stored = new Map(memo);
  await extension.deactivate();
  memo.clear();
  for (const [k, v] of stored) memo.set(k, v);
  assert.notDeepStrictEqual({ model: firstRecent().model, effort: firstRecent().effort }, { model, effort }, 'the global state the next window gets lacks the pick');
  start();
  assert.deepStrictEqual({ model: firstRecent().model, effort: firstRecent().effort }, { model, effort }, 'the next window puts it first in Recent models');
  assert.strictEqual((memo.get(EFFORTS_KEY) || {})[model], effort, 'with its effort the one last picked with the model');
  assert.strictEqual(lastUsed(), model, 'and new conversations start on it');
});
