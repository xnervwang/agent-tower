// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model list and picker (src/host/models.js): Choose Model for New Conversations writes the model picked to the
 * model setting of its agent's new conversations; the picker of an OpenCode conversation's first message keeps its
 * pick in Recent models alone; startListed() says whether a new OpenCode conversation starts on a model OpenCode lists
 * (the one set for new OpenCode conversations, else the one picked last), else its first message asks.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');
const { createModels, fullId, KEPT_KEY } = require('../../src/host/models');

const GROK = { id: 'amazon-bedrock/us.xai.grok-4.7', invokeId: 'us.xai.grok-4.7', providerId: 'amazon-bedrock', name: 'Grok 4.7', contextWindow: 256000 };
const KIMI = { id: 'amazon-bedrock/moonshotai.kimi-k2.5', invokeId: 'moonshotai.kimi-k2.5', providerId: 'amazon-bedrock', name: 'Kimi K2.5' };
const SONNET = { id: 'claude/sonnet', name: 'Sonnet' };
const OC_MODEL = 'agentTower.chat.openCodeNewConversationModel';

/* The extension's global state, as a Map. */
function memento(entries = []) {
  const map = new Map(entries);
  return { map, get: (k, d) => (map.has(k) ? map.get(k) : d), update: async (k, v) => { map.set(k, v); } };
}
/* The file of the models used last (src/engines/start-choice.js createKept()), held in memory. */
function keptStore(model = '') {
  const kept = { model };
  return { read: () => ({ model: kept.model, efforts: {} }), set: (m) => { kept.model = m; } };
}

function setup({ models = [GROK, KIMI], memo, kept } = {}) {
  const { vscode, control } = fake.create();
  let calls = 0;
  const m = createModels({ vscode, listModels: async () => { calls++; if (models instanceof Error) throw models; return models; }, memo, kept });
  return { m, control, vscode, calls: () => calls };
}
/* The OpenCode model picked last: the first of Recent models (KEPT_KEY). */
const keptOf = (memo) => ((memo.map.get(KEPT_KEY) || [])[0] || {}).model;
const keeping = (model) => [[KEPT_KEY, [{ model, effort: '' }]]];
const settingWrites = (s) => s.control.state.configWrites.filter((w) => /NewConversation(Model|Effort)$|\.model$/.test(w[0]));
const FIRST = { agent: 'opencode', firstMessage: true };

test('a model is found by provider/id or by bare id, from the last list', async () => {
  const s = setup();
  assert.strictEqual(await s.m.byName('amazon-bedrock/us.xai.grok-4.7'), GROK);
  assert.strictEqual(await s.m.byName('moonshotai.kimi-k2.5'), KIMI);
  assert.strictEqual(s.m.cached('amazon-bedrock/moonshotai.kimi-k2.5'), KIMI);
  assert.strictEqual(fullId({ id: 'x' }), 'x');
  assert.strictEqual(fullId({ id: 'm', providerId: 'p' }), 'p/m');
  assert.strictEqual(fullId(GROK), 'amazon-bedrock/us.xai.grok-4.7', 'an id that already names its provider is kept');
});

test('the picker lists the models by provider; with no models the message says how to connect a provider', async () => {
  const s = setup();
  s.control.state.pickAnswer = (list) => list.filter((i) => i.model)[1];
  assert.strictEqual(await s.m.pick(), KIMI);
  const listed = s.control.state.picks[0].list;
  assert.deepStrictEqual(listed.map((i) => (i.model ? i.description : `# ${i.label}`)), ['# OpenCode · amazon-bedrock', 'amazon-bedrock/us.xai.grok-4.7', 'amazon-bedrock/moonshotai.kimi-k2.5'], 'these models carry no vendor, so the heading names the provider by its id');
  assert.match(listed[1].detail, /256K context/);
  const none = setup({ models: [] });
  assert.strictEqual(await none.m.pick(), null);
  assert.match(none.control.state.said.at(-1).message, /opencode auth login/);
  assert.strictEqual(await none.m.cached('x'), null);
});

test('the list is asked for each time, since OpenCode learns context windows as models are used', async () => {
  const s = setup({ models: new Error('server down') });
  await assert.rejects(s.m.list(), /server down/);
  await assert.rejects(s.m.list(), /server down/);
  assert.strictEqual(s.calls(), 2);
});

test("the first message's pick is that conversation's alone: kept in Recent models, no setting written, whatever agent New Conversation starts", async () => {
  for (const engine of [undefined, 'auto', 'claude', 'opencode']) {
    const memo = memento();
    const s = setup({ memo });
    s.control.state.config['agentTower.chat.engine'] = engine;
    s.control.state.pickAnswer = (list) => list.filter((i) => i.model)[1];
    assert.strictEqual(await s.m.pick(undefined, FIRST), KIMI);
    assert.deepStrictEqual(settingWrites(s), [], `engine ${engine}: no setting is written`);
    assert.strictEqual(keptOf(memo), 'amazon-bedrock/moonshotai.kimi-k2.5', 'it is first in Recent models');
    assert.strictEqual(s.m.startListed(), true, `engine ${engine}: a new OpenCode conversation starts on it, without asking`);
  }
});

test('Choose Model for New Conversations writes the model setting of its agent\'s new conversations, in the settings that set it', async () => {
  const opus = { id: 'claude/opus', invokeId: 'opus', providerId: 'claude', vendor: 'Anthropic', name: 'Opus' };
  const gpt = { id: 'codex/gpt-5.5', invokeId: 'gpt-5.5', providerId: 'codex', vendor: 'openai', name: 'GPT-5.5' };
  const gem = { id: 'antigravity/gemini-3-pro', invokeId: 'gemini-3-pro', providerId: 'antigravity', vendor: 'Google', name: 'Gemini 3 Pro' };
  const memo = memento();
  const s = setup({ models: [GROK, opus, gpt, gem], memo });
  const G = s.vscode.ConfigurationTarget.Global;
  for (const m of [opus, gpt, gem, GROK]) {
    s.control.state.pickAnswer = (list) => list.find((i) => i.model === m);
    assert.strictEqual(await s.m.pick(), m);
  }
  assert.deepStrictEqual(settingWrites(s), [['agentTower.chat.claudeNewConversationModel', 'opus', G], ['agentTower.chat.codexNewConversationModel', 'gpt-5.5', G],
    ['agentTower.chat.antigravityNewConversationModel', 'gemini-3-pro', G], [OC_MODEL, 'amazon-bedrock/us.xai.grok-4.7', G]],
  'each in the user\'s settings, without the engine\'s prefix; Claude Code\'s settings.json and Codex\'s config.toml are not written');
  assert.strictEqual(keptOf(memo), undefined, 'the command\'s pick is no use of the model, so Recent models is left alone');
  s.control.state.workspaceConfig[OC_MODEL] = 'amazon-bedrock/us.xai.grok-4.7';
  s.control.state.pickAnswer = (list) => list.find((i) => i.model === GROK);
  await s.m.pick();
  assert.deepStrictEqual(settingWrites(s).at(-1), [OC_MODEL, 'amazon-bedrock/us.xai.grok-4.7', s.vscode.ConfigurationTarget.Workspace], 'where the workspace sets it, the workspace\'s');
});

test('a new OpenCode conversation starts on the model set for it, else the one used last, while OpenCode lists it', async () => {
  const kept = keptStore('amazon-bedrock/moonshotai.kimi-k2.5');
  const s = setup({ models: [GROK, KIMI, SONNET], kept });
  assert.strictEqual(s.m.startListed(), false, 'not before the models are listed: the window checks it against the list');
  await s.m.list();
  assert.strictEqual(s.m.startListed(), true, 'the one used last');
  kept.set('gone/model');
  assert.strictEqual(s.m.startListed(), false, 'one OpenCode no longer lists is not used, so the first message asks again');
  s.control.state.config[OC_MODEL] = 'amazon-bedrock/us.xai.grok-4.7';
  assert.strictEqual(s.m.startListed(), true, 'the one set for new OpenCode conversations');
  s.control.state.config[OC_MODEL] = 'gone/other';
  kept.set('amazon-bedrock/us.xai.grok-4.7');
  assert.strictEqual(s.m.startListed(), true, 'one set that OpenCode no longer lists gives way to the one used last');
  const bare = setup();
  await bare.m.list();
  assert.strictEqual(bare.m.startListed(), false, 'nothing kept, nothing set');
});

test('the OpenCode model picked last is the first of Recent models, and one the global state had under its earlier key moves there', async () => {
  const memo = memento([['agentTower.chat.openCodeModel', 'amazon-bedrock/moonshotai.kimi-k2.5']]);
  const s = setup({ memo });
  await s.m.list();
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(s.m.startListed(), true, 'a new OpenCode conversation starts on it');
  assert.deepStrictEqual([keptOf(memo), memo.map.has('agentTower.chat.openCodeModel') ? memo.map.get('agentTower.chat.openCodeModel') : 'gone'],
    ['amazon-bedrock/moonshotai.kimi-k2.5', undefined], 'it is first in Recent models, and the earlier key is taken out');

  const both = memento([['agentTower.chat.openCodeModel', 'amazon-bedrock/moonshotai.kimi-k2.5'], ...keeping('amazon-bedrock/us.xai.grok-4.7')]);
  setup({ memo: both });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(keptOf(both), 'amazon-bedrock/us.xai.grok-4.7', 'Recent models naming a model already, that one stays first');
});

test("Choose Model lists Claude Code's models first, then Codex's, then OpenCode's, whatever order the engines list them in", async () => {
  const opus = { id: 'claude/opus', invokeId: 'opus', providerId: 'claude', vendor: 'Anthropic', name: 'Opus' };
  const gpt = { id: 'codex/gpt-5.5', invokeId: 'gpt-5.5', providerId: 'codex', vendor: 'openai', name: 'GPT-5.5' };
  const grok = { ...GROK, vendor: 'Amazon Bedrock' };
  const s = setup({ models: [grok, opus, gpt] });
  await s.m.pick();
  const listed = s.control.state.picks[0].list;
  assert.deepStrictEqual(listed.map((i) => (i.model ? i.description : `# ${i.label}`)),
    ['# Claude Code', 'claude/opus', '# Codex', 'codex/gpt-5.5', '# OpenCode · Amazon Bedrock', 'amazon-bedrock/us.xai.grok-4.7']);
});
