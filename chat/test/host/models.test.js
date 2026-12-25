// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');
const { createModels, fullId, KEPT_KEY } = require('../../src/host/models');

const GROK = { id: 'amazon-bedrock/us.xai.grok-4.7', invokeId: 'us.xai.grok-4.7', providerId: 'amazon-bedrock', name: 'Grok 4.7', contextWindow: 256000 };
const KIMI = { id: 'amazon-bedrock/moonshotai.kimi-k2.5', invokeId: 'moonshotai.kimi-k2.5', providerId: 'amazon-bedrock', name: 'Kimi K2.5' };

const SONNET = { id: 'claude/sonnet', name: 'Sonnet' };

/* The extension's global state, as a Map. */
function memento(entries = []) {
  const map = new Map(entries);
  return { map, get: (k, d) => (map.has(k) ? map.get(k) : d), update: async (k, v) => { map.set(k, v); } };
}

function setup({ models = [GROK, KIMI], def, memo, agentOf } = {}) {
  const { vscode, control } = fake.create();
  let calls = 0;
  const m = createModels({ vscode, listModels: async () => { calls++; if (models instanceof Error) throw models; return models; }, defaultModel: def, memo, agentOf });
  return { m, control, vscode, calls: () => calls };
}
/* The OpenCode model picked last: the first of Recent models (KEPT_KEY). */
const keptOf = (memo) => ((memo.map.get(KEPT_KEY) || [])[0] || {}).model;
const keeping = (model) => [[KEPT_KEY, [{ model, effort: '' }]]];
const modelWrites = (s) => s.control.state.configWrites.filter((w) => w[0] === 'agentTower.chat.model');
const FIRST = { agent: 'opencode', firstMessage: true };

test('the setting names the model, by provider/id or by bare id', async () => {
  const s = setup();
  s.control.state.config['agentTower.chat.model'] = 'amazon-bedrock/us.xai.grok-4.7';
  assert.strictEqual(await s.m.forNew(), GROK);
  s.control.state.config['agentTower.chat.model'] = 'moonshotai.kimi-k2.5';
  assert.strictEqual(await s.m.forNew(), KIMI);
  assert.strictEqual(s.m.cached('amazon-bedrock/moonshotai.kimi-k2.5'), KIMI);
  assert.strictEqual(fullId({ id: 'x' }), 'x');
  assert.strictEqual(fullId({ id: 'm', providerId: 'p' }), 'p/m');
  assert.strictEqual(fullId(GROK), 'amazon-bedrock/us.xai.grok-4.7', 'an id that already names its provider is kept');
});

test("without the setting: the backend's default, then the user's pick, which is saved", async () => {
  const byObj = setup({ def: async () => KIMI });
  assert.strictEqual(await byObj.m.forNew(), KIMI);
  const byName = setup({ def: async () => 'amazon-bedrock/us.xai.grok-4.7' });
  assert.strictEqual(await byName.m.forNew(), GROK);

  const s = setup({ def: async () => { throw new Error('no default'); } });
  assert.strictEqual(await s.m.forNew(), null, 'dismissed');
  s.control.state.pickAnswer = (list) => list.filter((i) => i.model)[1];
  assert.strictEqual(await s.m.forNew(), KIMI);
  assert.deepStrictEqual(s.control.state.configWrites.at(-1), ['agentTower.chat.model', 'amazon-bedrock/moonshotai.kimi-k2.5', s.vscode.ConfigurationTarget.Global]);
  const listed = s.control.state.picks[0].list;
  assert.deepStrictEqual(listed.map((i) => (i.model ? i.description : `# ${i.label}`)), ['# amazon-bedrock', 'amazon-bedrock/us.xai.grok-4.7', 'amazon-bedrock/moonshotai.kimi-k2.5'], 'these models carry no vendor, so the heading is the provider id');
  assert.match(listed[1].detail, /256K context/);
});

test('a named model that is not connected asks for another; with no models the message says how to connect a provider', async () => {
  const s = setup();
  s.control.state.config['agentTower.chat.model'] = 'gone/model';
  s.control.state.pickAnswer = (list) => list.find((i) => i.model);
  assert.strictEqual(await s.m.forNew(), GROK);
  assert.match(s.control.state.picks[0].opts.placeHolder, /gone\/model is not among/);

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

test("unless agentTower.chat.engine is opencode, the first message's pick is kept for later new OpenCode conversations and agentTower.chat.model is left as it was", async () => {
  for (const engine of [undefined, 'auto', 'claude', 'codex']) {
    const memo = memento();
    const s = setup({ memo });
    s.control.state.config['agentTower.chat.engine'] = engine;
    s.control.state.pickAnswer = (list) => list.filter((i) => i.model)[1];
    assert.strictEqual(await s.m.pick(undefined, FIRST), KIMI);
    assert.deepStrictEqual(modelWrites(s), [], `engine ${engine}: the model setting is not written (at auto it would make New Conversation start OpenCode)`);
    assert.strictEqual(keptOf(memo), 'amazon-bedrock/moonshotai.kimi-k2.5');
    assert.strictEqual(s.m.keptListed(), KIMI, `engine ${engine}: a new OpenCode conversation starts with it, without asking`);

    /* Another window, or the same after a reload: it has the kept model once it has listed the models. */
    const next = setup({ memo });
    next.control.state.config['agentTower.chat.engine'] = engine;
    assert.strictEqual(next.m.keptListed(), null, 'not before the models are listed: the window checks the kept model against the list');
    await next.m.list();
    assert.strictEqual(next.m.keptListed(), KIMI);
    assert.strictEqual(next.control.state.picks.length, 0);
  }
});

test('at engine opencode the pick goes in agentTower.chat.model, as OpenCode Agent Plus kept it', async () => {
  const memo = memento();
  const s = setup({ memo });
  s.control.state.config['agentTower.chat.engine'] = 'opencode';
  s.control.state.pickAnswer = (list) => list.find((i) => i.model);
  assert.strictEqual(await s.m.pick(undefined, FIRST), GROK);
  assert.deepStrictEqual(modelWrites(s), [['agentTower.chat.model', 'amazon-bedrock/us.xai.grok-4.7', s.vscode.ConfigurationTarget.Global]]);
  assert.strictEqual(s.m.keptListed(), null, 'the setting names an OpenCode model, which comes first');
});

test('Choose Model for New Conversations still sets agentTower.chat.model; an OpenCode model there comes before the kept one', async () => {
  const memo = memento(keeping('amazon-bedrock/moonshotai.kimi-k2.5'));
  const s = setup({ models: [GROK, KIMI, SONNET], memo });
  s.control.state.config['agentTower.chat.engine'] = 'auto';
  s.control.state.pickAnswer = (list) => list.find((i) => i.model === GROK);
  assert.strictEqual(await s.m.pick(), GROK);
  assert.deepStrictEqual(modelWrites(s), [['agentTower.chat.model', 'amazon-bedrock/us.xai.grok-4.7', s.vscode.ConfigurationTarget.Global]]);
  assert.strictEqual(s.m.keptListed(), null, 'the OpenCode model in the setting comes first');
  assert.strictEqual(keptOf(memo), 'amazon-bedrock/us.xai.grok-4.7', 'the OpenCode model picked last is the one kept');

  s.control.state.pickAnswer = (list) => list.find((i) => i.model === SONNET);
  assert.strictEqual(await s.m.pick(), SONNET);
  assert.deepStrictEqual(modelWrites(s).at(-1), ['agentTower.chat.model', 'claude/sonnet', s.vscode.ConfigurationTarget.Global]);
  assert.strictEqual(keptOf(memo), 'amazon-bedrock/us.xai.grok-4.7', 'a Claude Code model is not kept for OpenCode');
  assert.strictEqual(s.m.keptListed(), GROK, 'with another agent\'s model in the setting, new OpenCode conversations take the kept one again');
});

test('a kept model OpenCode no longer lists is not used, so the first message asks again', async () => {
  const memo = memento(keeping('gone/model'));
  const s = setup({ memo });
  s.control.state.config['agentTower.chat.engine'] = 'auto';
  await s.m.list();
  assert.strictEqual(s.m.keptListed(), null);
  const bare = setup();
  await bare.m.list();
  assert.strictEqual(bare.m.keptListed(), null, 'nothing kept, or no global state');
});

test('the OpenCode model picked last is the first of Recent models, and one the global state had under its earlier key moves there', async () => {
  const memo = memento([['agentTower.chat.openCodeModel', 'amazon-bedrock/moonshotai.kimi-k2.5']]);
  const s = setup({ memo });
  await s.m.list();
  assert.strictEqual(s.m.keptListed(), KIMI, 'a new OpenCode conversation starts on it');
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual([keptOf(memo), memo.map.has('agentTower.chat.openCodeModel') ? memo.map.get('agentTower.chat.openCodeModel') : 'gone'],
    ['amazon-bedrock/moonshotai.kimi-k2.5', undefined], 'it is first in Recent models, and the earlier key is taken out');

  const both = memento([['agentTower.chat.openCodeModel', 'amazon-bedrock/moonshotai.kimi-k2.5'], ...keeping('amazon-bedrock/us.xai.grok-4.7')]);
  setup({ memo: both });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(keptOf(both), 'amazon-bedrock/us.xai.grok-4.7', 'Recent models naming a model already, that one stays first');
});

test("Choose Model for New Conversations saves a Claude Code or Codex model where that agent keeps the model of its new conversations", async () => {
  const opus = { id: 'claude/opus', invokeId: 'opus', providerId: 'claude', vendor: 'Anthropic', name: 'Opus' };
  const gpt = { id: 'codex/gpt-5.5', invokeId: 'gpt-5.5', providerId: 'codex', vendor: 'openai', name: 'GPT-5.5' };
  const saved = [];
  const agentOf = (id) => ({ keepModelForNew: async (model) => { saved.push([id, model]); return true; } });
  const memo = memento();
  const s = setup({ models: [GROK, opus, gpt], memo, agentOf });
  for (const m of [opus, gpt, GROK]) {
    s.control.state.pickAnswer = (list) => list.find((i) => i.model === m);
    assert.strictEqual(await s.m.pick(), m);
  }
  await new Promise((r) => setImmediate(r));
  assert.deepStrictEqual(saved, [['claude', 'claude/opus'], ['codex', 'codex/gpt-5.5']], 'each agent is told its own model; an OpenCode model goes to Recent models');
  assert.strictEqual(keptOf(memo), 'amazon-bedrock/us.xai.grok-4.7');
});

test("Choose Model lists Claude Code's models first, then Codex's, then OpenCode's, whatever order the engines list them in", async () => {
  const opus = { id: 'claude/opus', invokeId: 'opus', providerId: 'claude', vendor: 'Anthropic', name: 'Opus' };
  const gpt = { id: 'codex/gpt-5.5', invokeId: 'gpt-5.5', providerId: 'codex', vendor: 'openai', name: 'GPT-5.5' };
  const grok = { ...GROK, vendor: 'Amazon Bedrock' };
  const s = setup({ models: [grok, opus, gpt] });
  await s.m.pick();
  const listed = s.control.state.picks[0].list;
  assert.deepStrictEqual(listed.map((i) => (i.model ? i.description : `# ${i.label}`)),
    ['# Anthropic', 'claude/opus', '# openai', 'codex/gpt-5.5', '# Amazon Bedrock', 'amazon-bedrock/us.xai.grok-4.7']);
});
