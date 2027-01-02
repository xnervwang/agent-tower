// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings and Choose Model list the agents in the order Claude Code, Codex, OpenCode; agentTower.chat.engine and
 * agentTower.chat.runInBackground have Antigravity between Codex and OpenCode, the order auto looks for the programs in.
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fake = require('./fake-vscode');
const { createModels } = require('../../src/host/models');

const PKG = require(path.join(__dirname, '..', '..', '..', 'package.json'));
const props = PKG.contributes.configuration.properties;

test('agentTower.chat.engine lists Claude Code, Codex, Antigravity and OpenCode in that order', () => {
  const engine = props['agentTower.chat.engine'];
  assert.deepStrictEqual(engine.enum, ['auto', 'claude', 'codex', 'antigravity', 'opencode']);
  assert.deepStrictEqual(engine.enumDescriptions.slice(1).map((d) => d.split(/[:,]/)[0]), ['Claude Code', 'Codex', 'Antigravity', 'OpenCode'], 'each description beside its value');
  const inOrder = (text, words) => {
    const at = words.map((w) => text.indexOf(w));
    return at.every((i) => i >= 0) && at.every((i, n) => n === 0 || i > at[n - 1]);
  };
  assert.ok(inOrder(engine.markdownDescription, ['**New Claude Code Conversation**', '**New Codex Conversation in a Tab**', '**New OpenCode Conversation**']));
  const own = Object.keys(props).filter((k) => /^agentTower\.chat\.[a-zA-Z]+NewConversation(Model|Effort)$/.test(k));
  assert.deepStrictEqual(own, ['claude', 'codex', 'antigravity', 'openCode'].flatMap((a) => [`agentTower.chat.${a}NewConversationModel`, `agentTower.chat.${a}NewConversationEffort`]),
    'the model and effort of each agent\'s new conversations, in the order of agentTower.chat.engine');
  const bg = props['agentTower.chat.runInBackground'].markdownDescription;
  assert.ok(inOrder(bg, ['Claude Code, Codex, Antigravity and OpenCode conversations run']));
  assert.ok(inOrder(bg, ['a Claude Code turn finish', 'Codex, Antigravity and OpenCode turns']), 'what a reload does with the setting off');
});

test('Choose Model lists Claude Code\'s models first, then Codex\'s, then OpenCode\'s providers, each group in the order listed', async () => {
  const { vscode, control } = fake.create();
  const m = (id, vendor) => ({ id, providerId: id.split('/')[0], invokeId: id.split('/')[1], name: id.split('/')[1], vendor, contextWindow: 0 });
  control.state.pickAnswer = () => undefined;
  const models = createModels({ vscode, listModels: async () => [m('amazon-bedrock/us.xai.grok-4.7', 'Amazon Bedrock'), m('claude/sonnet', 'Claude Code'),
    m('claude/opus', 'Claude Code'), m('codex/gpt-6', 'Codex'), m('amazon-bedrock/openai.gpt-5.6-luna', 'Amazon Bedrock')] });
  await models.pick();
  const list = control.state.picks[0].list;
  const rows = list.map((i) => (i.kind === vscode.QuickPickItemKind.Separator ? '#' : i.description));
  assert.deepStrictEqual(rows.filter((r) => r !== '#'), ['claude/sonnet', 'claude/opus', 'codex/gpt-6', 'amazon-bedrock/us.xai.grok-4.7', 'amazon-bedrock/openai.gpt-5.6-luna']);
  assert.strictEqual(rows.filter((r) => r === '#').length, 3, 'a heading for each group');
});

test("Choose Model lists Antigravity's models after Codex's and before OpenCode's providers", async () => {
  const { vscode, control } = fake.create();
  const m = (id, vendor) => ({ id, providerId: id.split('/')[0], invokeId: id.split('/')[1], name: id.split('/')[1], vendor, contextWindow: 0 });
  control.state.pickAnswer = () => undefined;
  const models = createModels({ vscode, listModels: async () => [m('amazon-bedrock/us.xai.grok-4.7', 'Amazon Bedrock'), m('antigravity/gemini-pro', 'Google'),
    m('codex/gpt-6', 'Codex'), m('claude/opus', 'Claude Code')] });
  await models.pick();
  const rows = control.state.picks[0].list.map((i) => (i.kind === vscode.QuickPickItemKind.Separator ? `# ${i.label}` : i.description));
  assert.deepStrictEqual(rows, ['# Claude Code', 'claude/opus', '# Codex', 'codex/gpt-6', '# Antigravity', 'antigravity/gemini-pro', '# OpenCode · Amazon Bedrock', 'amazon-bedrock/us.xai.grok-4.7']);
});
