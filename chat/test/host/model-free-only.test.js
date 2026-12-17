// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * With OpenCode's own free models the only ones OpenCode lists, the window's list still has Claude Code's and Codex's
 * models in it (src/engines/index.js listModels gathers every engine's). Those are not providers OpenCode has
 * connected: with agentTower.chat.openCodeModels at auto the free models stay listed, and the picker an OpenCode
 * conversation shows before its first message lists OpenCode's models alone, as OpenCode Agent Plus did.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');
const { createModels, visibleModels } = require('../../src/host/models');

const model = (id, vendor) => ({ id, providerId: id.split('/')[0], invokeId: id.split('/')[1], name: id.split('/')[1], vendor, contextWindow: 0 });
const FREE = [model('opencode/big-pickle', 'OpenCode'), model('opencode/qwen4-max-free', 'OpenCode')];
const OTHERS = [model('claude/default', 'Anthropic'), model('claude/sonnet', 'Anthropic'), model('codex/gpt-5.5', 'OpenAI')];
const BEDROCK = [model('amazon-bedrock/us.xai.grok-4.7', 'Amazon Bedrock')];
const ids = (l) => l.map((m) => m.id);

test("auto: Claude Code's and Codex's models are not a provider OpenCode connected", () => {
  assert.deepEqual(ids(visibleModels([...OTHERS, ...FREE], 'auto', '')), ids([...OTHERS, ...FREE]), 'the free models stay with only the other agents listed');
  assert.deepEqual(ids(visibleModels([...OTHERS, ...FREE, ...BEDROCK], 'auto', '')), ids([...OTHERS, ...BEDROCK]), 'a connected provider of OpenCode still leaves them out');
  assert.deepEqual(ids(visibleModels([...OTHERS, ...FREE], 'hide', '')), ids(OTHERS), 'hide still leaves them out');
});

test("an OpenCode conversation's picker lists OpenCode's models alone, the free ones first in the list", async () => {
  const { vscode, control } = fake.create();
  control.state.pickAnswer = (list) => list.find((i) => i.model);
  const models = createModels({ vscode, listModels: async () => [...OTHERS, ...FREE] });
  const chosen = await models.pick(undefined, { agent: 'opencode' });
  assert.equal(chosen.id, 'opencode/big-pickle', 'the first model offered, which Enter takes, is an OpenCode one');
  const list = control.state.picks[0].list;
  assert.deepEqual(list.map((i) => (i.kind === vscode.QuickPickItemKind.Separator ? `# ${i.label}` : i.description)),
    ["# OpenCode's free models (opencode.ai)", 'opencode/big-pickle', 'opencode/qwen4-max-free']);
  assert.deepEqual(control.state.configWrites.at(-1), ['agentTower.chat.model', 'opencode/big-pickle', vscode.ConfigurationTarget.Global]);
  assert.ok(models.cached('claude/default'), 'the window keeps every agent\'s list for the rest');
  control.state.pickAnswer = () => undefined;
  await models.pick();
  assert.deepEqual(control.state.picks[1].list.filter((i) => i.model).map((i) => i.description), ids([...OTHERS, ...FREE]),
    'Choose Model for New Conversations still lists every agent\'s');
});
