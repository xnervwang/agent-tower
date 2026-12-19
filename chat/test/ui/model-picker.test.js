// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Tests for the model picker's rows in media/composer.js (modelVariant, modelFamilies, filterModelFamilies). */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../media/composer.js');

const MODELS = [
  { id: 'amazon-bedrock/us.openai.gpt-5.6-luna', name: 'GPT-5.6 Luna (US)', group: 'Amazon Bedrock' },
  { id: 'amazon-bedrock/openai.gpt-5.6-luna', name: 'GPT-5.6 Luna', group: 'Amazon Bedrock' },
  { id: 'amazon-bedrock/in.openai.gpt-5.6-luna', name: 'GPT-5.6 Luna (India)', group: 'Amazon Bedrock' },
  { id: 'amazon-bedrock/global.openai.gpt-5.6-luna', name: 'GPT-5.6 Luna (Global)', group: 'Amazon Bedrock' },
  { id: 'amazon-bedrock/eu.amazon.nova-pro-v1:0', name: 'Nova Pro (EU)', group: 'Amazon Bedrock' },
  { id: 'amazon-bedrock/apac.amazon.nova-pro-v1:0', name: 'Nova Pro (APAC)', group: 'Amazon Bedrock' },
  { id: 'amazon-bedrock/deepseek.v3.2', name: 'DeepSeek V3.2', group: 'Amazon Bedrock' },
  { id: 'anthropic/claude-sonnet-5', name: 'Claude Sonnet 5', group: 'Anthropic' },
];
const families = () => C.modelFamilies(MODELS, (m) => m.group);

test('a leading geography counts only when a vendor and a model follow it', () => {
  assert.deepEqual(C.modelVariant('amazon-bedrock/us.xai.grok-4.7'), { base: 'amazon-bedrock/xai.grok-4.7', geo: 'us', label: 'US' });
  assert.deepEqual(C.modelVariant('amazon-bedrock/us-gov.anthropic.claude-sonnet-5'), { base: 'amazon-bedrock/anthropic.claude-sonnet-5', geo: 'us-gov', label: 'GovCloud' });
  assert.equal(C.modelVariant('amazon-bedrock/deepseek.v3.2').geo, '', 'deepseek is a vendor');
  assert.equal(C.modelVariant('amazon-bedrock/in.openai.gpt-5.6-luna').label, 'India');
  assert.equal(C.modelVariant('anthropic/claude-sonnet-5').label, 'In-Region');
});

test("a model's geographies share one row, named without them, with the geographies first and the In-Region id last", () => {
  const g = families();
  assert.deepEqual(g.map((x) => x.label), ['Amazon Bedrock', 'Anthropic']);
  const bedrock = g[0].families;
  assert.deepEqual(bedrock.map((f) => f.name), ['DeepSeek V3.2', 'GPT-5.6 Luna', 'Nova Pro']);
  const luna = bedrock.find((f) => f.name === 'GPT-5.6 Luna');
  assert.deepEqual(luna.variants.map((v) => v.label), ['Global', 'US', 'India', 'In-Region']);
  assert.equal(luna.key, 'amazon-bedrock/openai.gpt-5.6-luna');
  const nova = bedrock.find((f) => f.name === 'Nova Pro');
  assert.deepEqual(nova.variants.map((v) => v.label), ['EU', 'APAC'], 'with no In-Region id, the name drops the geography');
});

test('the filter matches names, ids and geographies, and keeps only the matching variants', () => {
  const only = (q) => C.filterModelFamilies(families(), q).map((g) => [g.label, g.families.map((f) => [f.name, f.variants.map((v) => v.label)])]);
  assert.deepEqual(only('luna india'), [['Amazon Bedrock', [['GPT-5.6 Luna', ['India']]]]]);
  assert.deepEqual(only('NOVA'), [['Amazon Bedrock', [['Nova Pro', ['EU', 'APAC']]]]]);
  assert.deepEqual(only('anthropic'), [['Anthropic', [['Claude Sonnet 5', ['In-Region']]]]], 'the group name counts too');
  assert.deepEqual(only('nothing like this'), []);
  assert.equal(C.filterModelFamilies(families(), '  ').length, 2, 'an empty filter keeps everything');
});

test("a model's description reads as Claude Code's model list reads it: the details under the name, the version in the name", () => {
  const w = (name, description) => { const r = C.modelWords(name, description); return [r.name, r.details]; };
  assert.deepEqual(w('Haiku 4.5', 'Haiku 4.5 · Fastest for quick answers'), ['Haiku 4.5', 'Fastest for quick answers']);
  assert.deepEqual(w('Opus', 'Opus 4.6 · Legacy'), ['Opus 4.6', 'Legacy'], 'the head adds a version to the name');
  assert.deepEqual(w('Sonnet 4.6 (1M context)', 'Sonnet 4.6 (1M context) · Legacy'), ['Sonnet 4.6 (1M context)', 'Legacy']);
  assert.deepEqual(w('Default', 'Use the default model (currently Opus 5.5)'), ['Default', 'Use the default model (currently Opus 5.5)'], 'no head: the line as it is');
  assert.deepEqual(w('Opus 4.6 (1M context)', 'Opus 4.6 for long sessions'), ['Opus 4.6 (1M context)', 'Opus 4.6 for long sessions']);
  assert.deepEqual(w('Max', 'Costs $3 · per million'), ['Max', 'Costs $3 · per million'], 'a head with a price is not a name');
  assert.deepEqual(w('Fable 5', 'Custom model · claude-fable-5'), ['Fable 5', 'Custom model · claude-fable-5'], 'a head that is another name stays');
});

test("a Claude Code page lists its models in the order the program gives, with no Reload, and only OpenCode's offers Reload and Connect a provider", () => {
  const list = [{ id: 'claude/default', name: 'Default' }, { id: 'claude/claude-fable-5-2', name: 'Fable 5.2' }, { id: 'claude/sonnet', name: 'Sonnet 5.5' }, { id: 'claude/opus', name: 'Opus 5.5' }];
  const one = (o) => C.modelFamilies(list, () => 'Anthropic', o)[0].families.map((f) => f.name);
  assert.deepEqual(one({ ordered: true }), ['Default', 'Fable 5.2', 'Sonnet 5.5', 'Opus 5.5'], 'in the order the program lists them');
  assert.deepEqual(one(), ['Default', 'Fable 5.2', 'Opus 5.5', 'Sonnet 5.5'], 'by name without');
  const fs = require('fs');
  const path = require('path');
  const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(PAGE, /C\.modelFamilies\(listed\.before, groupOf, \{ ordered: AGENT === 'Claude Code', apart: AGENT === 'Claude Code' \}\)/);
  assert.match(PAGE, /if \(AGENT === 'OpenCode'\) actions\.push\(modelRow\('model-action', 'Reload the model list', '', \{ action: 'reload' \}, false\)\);/,
    "a Codex page's list asks again itself, with Codex's Retry where it could not list them");
  assert.match(INDEX, /connectProvider: \(conv\.engine \|\| 'opencode'\) === 'opencode' \? \(\) => connectProvider\(\) : undefined,/);
});

test('the listed model a conversation runs is the one of its id, else the one only a context mark tells apart; In use only when none is', () => {
  const list = [{ id: 'claude/us.anthropic.claude-sonnet-4-6' }, { id: 'claude/us.anthropic.claude-sonnet-4-6[1m]' }, { id: 'claude/global.anthropic.claude-opus-5-5[1m]' }];
  assert.equal(C.listedCurrent(list, 'claude/global.anthropic.claude-opus-5-5'), 'claude/global.anthropic.claude-opus-5-5[1m]', 'Claude Code runs the [1m] model it lists under the bare id');
  assert.equal(C.listedCurrent(list, 'claude/us.anthropic.claude-sonnet-4-6'), 'claude/us.anthropic.claude-sonnet-4-6', 'its own id first');
  assert.equal(C.listedCurrent([{ id: 'a/x[1m]' }, { id: 'a/x[2m]' }], 'a/x'), '', 'two it could be: neither');
  assert.equal(C.listedCurrent(list, 'claude/other'), '', 'none: In use');
  const PAGE = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(PAGE, /return \(AGENT === 'Claude Code' \? C\.claudeCurrent\(models\.list, given, models\.selection\) : C\.listedCurrent\(models\.list, given\)\) \|\| given;/);
  assert.match(PAGE, /if \(AGENT !== 'Claude Code' && current && !query && !models\.list\.some\(\(x\) => x\.id === current\)\) \{\n\s*out\.push\(section\('In use'/,
    "an OpenCode page's In use; a Claude Code page checks Default instead (claude-model-menu.test.js)");
});
