// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words of a Claude Code page's model button, its tooltip and the Agent map card's model, as the Claude Code
 * panel's button, pill title and card give them (media/claude-model-name.js buttonName and cardName, composer.js
 * modelPillTip, chat.js paintModelBtn and mapModelName): a row whose model the panel cannot name by the row's name
 * ("Default" for the stand-in program's Default and a gateway's), a model the list has no row of by its id with
 * "(1M)" and "Fast", else "Other model", a Bedrock profile's ARN by the profile's id with the ARN in the tooltip, and
 * "Model" for an empty list. The page's lines are taken from chat.js as it is and run on lists in the shape the chat
 * panel hands the page. The ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const C = require('../../media/composer');
const P = require('../../media/chat.js');
const N = require('../../media/claude-model-name.js');
const SP = require('../../media/claude-start-pills.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const lineOf = (re) => (re.exec(PAGE) || [''])[0];
const LISTED = lineOf(/\n {2}const listedName = [^\n]+\n/);
const SERVED = lineOf(/\n {2}const servedNow = [^\n]+\n/);
function slice(from, to) {
  const at = PAGE.indexOf(from);
  const end = PAGE.indexOf(to, at);
  assert.ok(at >= 0 && end > at, `chat.js has ${from}`);
  return PAGE.slice(at, end);
}
/* The model button's lines up to where it reads the effort (paintModelBtn), and the card's function (mapModelName). */
const PILL = slice('  function paintModelBtn(loading) {', '    const effort = loading').slice('  function paintModelBtn(loading) {'.length);
const CARD = `${slice('  function mapModelName() {', '\n  }\n')}\n  }\n`;

/* What a page of agent `agent` writes on the model button and the map's card for the conversation on model `current`,
   with the model list `list`, the newest reply from `served` (the model the conversation was on then is `current`).
   Read so that the page's lines from before buttonName run too, for checking that these tests fail on them. */
function page({ agent = 'Claude Code', list, current, served = '', selection = '' }) {
  assert.ok(LISTED && SERVED, 'chat.js has listedName and servedNow');
  const ctx = {
    AGENT: agent, C, P, MN: agent === 'Claude Code' ? N : null, SP: agent === 'Claude Code' ? SP : null,
    models: { list, error: '', selection }, head: { model: current ? { id: current } : null, served: served ? { model: served, on: current, n: 1 } : null },
    modelSel: { dataset: { current } },
  };
  vm.createContext(ctx);
  vm.runInContext(`${LISTED}\n${SERVED}\n${CARD}\nfunction words(loading) {${PILL}\nreturn { name, unknown: typeof unknown === 'boolean' ? unknown : !!(unset && unset.unknown), address: typeof pill === 'object' && pill ? pill.address : '' };\n}`, ctx);
  return { ...ctx.words(false), card: ctx.mapModelName() };
}
const row = (value, name, resolvedModel, description) => ({ id: `claude/${value}`, name, vendor: 'Anthropic',
  ...(description ? { description } : {}), ...(resolvedModel ? { resolvedModel } : {}) });
const STAND_IN = Object.freeze([row('default', 'Default', 'claude-stand-in-1', 'The stand-in model')]);
const REAL = Object.freeze([
  row('default', 'Default (recommended)', 'claude-opus-5-5', 'Opus 5.5 \u00b7 Most capable for complex work'),
  row('sonnet', 'Sonnet', 'claude-sonnet-5-5', 'Sonnet 5.5 \u00b7 Best for everyday tasks'),
  row('haiku', 'Haiku', 'claude-haiku-4-5', 'Haiku 4.5 \u00b7 Fastest for quick answers'),
]);
const ARN = 'arn:aws:bedrock:us-east-1:111122223333:application-inference-profile/abcd1234';

test('a Default that resolves to a model of no known family is named "Default", as the panel\'s button names it', () => {
  for (const current of ['claude/claude-stand-in-1', 'claude/default']) {
    const got = page({ list: STAND_IN, current });
    assert.equal(got.name, 'Default', `${current}: not "claude-stand-in-1"`);
    assert.equal(got.card, 'Default', `${current}: the map's card the same`);
    assert.equal(got.unknown, false);
  }
  assert.equal(page({ list: STAND_IN, current: 'claude/claude-stand-in-1', served: 'claude-stand-in-1' }).name, 'Default', 'after its own reply too');
  const gateway = [row('default', 'Default', 'corp-gateway/large'), row('opus', 'Opus', 'opus-gateway-large', 'Opus 4.8 \u00b7 Most capable for complex work')];
  assert.equal(page({ list: gateway, current: 'claude/corp-gateway/large' }).name, 'Default', "a gateway's own name for the model");
  assert.equal(page({ list: gateway, current: 'claude/opus' }).name, 'Opus',
    "a family's row that resolves to a gateway's name by the row's name, not by the version its line gives");
});

test('Claude models keep the names they had: by the model a row resolves to, or by the model the reply came from', () => {
  assert.equal(page({ list: REAL, current: 'claude/claude-opus-5-5' }).name, 'Opus 5.5');
  assert.equal(page({ list: REAL, current: 'claude/default' }).name, 'Opus 5.5');
  assert.equal(page({ list: REAL, current: 'claude/sonnet' }).name, 'Sonnet 5.5');
  const haiku = page({ list: REAL, current: 'claude/claude-opus-5-5', served: 'claude-haiku-4-5' });
  assert.equal(haiku.name, 'Haiku 4.5', 'a reply from another family names that model');
  assert.equal(haiku.card, 'Opus 5.5', "the map's card counts no reply, as the panel's card");
  const own = [...REAL, row('research', 'Research profile', 'claude-opus-5-5', 'A profile of the organization')];
  assert.equal(page({ list: own, current: 'claude/research' }).name, 'Research profile', 'a row of a name of its own keeps it');
});

test('a model the list has no row of is named by its id with (1M) and Fast, else "Other model"; the card names none', () => {
  for (const [id, name] of [
    ['claude/claude-sonnet-4-5', 'Sonnet 4.5'],
    ['claude/claude-opus-4-1[1m]', 'Opus 4.1 (1M)'],
    ['claude/claude-opus-4-8-fast', 'Opus 4.8 Fast'],
    ['claude/corp-gateway/large', 'Other model'],
    ['claude/claude-opus-4-1-preview', 'Other model'],
  ]) {
    const got = page({ list: REAL, current: id });
    assert.equal(got.name, name, id);
    assert.equal(got.card, '', `${id}: no model on the card`);
  }
  assert.equal(page({ list: REAL, current: 'claude/corp-gateway/large', served: 'corp-gateway/large' }).name, 'Other model', 'after its reply too');
  assert.equal(N.OTHER, 'Other model');
});

test("a Bedrock profile's ARN is named by the profile's id, or a family's row by the family, the ARN in the tooltip", () => {
  const def = row('default', 'Default', 'claude-opus-5-5');
  const own = row(ARN, ARN, ARN, 'Custom model');
  const opus = row('opus', ARN, ARN, 'Custom model');
  assert.deepEqual(N.buttonName(own, [def, own], null, own.id), { name: 'abcd1234', address: ARN });
  assert.deepEqual(N.buttonName(opus, [def, opus], null, opus.id), { name: 'Opus', address: ARN }, 'the row of the family alone');
  assert.deepEqual(N.buttonName(opus, [def, opus, own], null, opus.id), { name: 'abcd1234', address: ARN }, 'one other row shares the ARN');
  assert.deepEqual(N.buttonName(opus, [def, opus], { model: 'claude-sonnet-5-5', on: opus.id, n: 1 }, opus.id), { name: 'abcd1234', address: ARN },
    'after a reply from another family');
  assert.equal(N.cardName(opus, [def, opus], null, opus.id), 'Opus');
  assert.deepEqual(N.buttonName(def, [def, opus], null, 'claude/default'), { name: 'Opus 5.5', address: '' }, 'another row is named as before');
  const got = page({ list: [def, own], current: own.id });
  assert.deepEqual([got.name, got.address, got.card], ['abcd1234', ARN, 'abcd1234']);
});

test('an empty list names no model: "Model", marked unknown', () => {
  const got = page({ list: [], current: 'claude/claude-opus-5-5' });
  assert.deepEqual([got.name, got.unknown, got.card], ['Model', true, '']);
  assert.deepEqual(N.buttonName(null, [], null, 'claude/claude-opus-5-5'), { name: '', address: '' });
});

test("before a model runs, the pick is named as the panel's button names it then", () => {
  const pick = (list, selection) => { const got = page({ list, current: '', selection }); return [got.name, got.unknown]; };
  const aliases = [row('default', 'Default', '', 'The model the program picks'), row('opus', 'Opus')];
  assert.deepEqual(pick(REAL, 'claude/default'), ['Opus 5.5', false]);
  assert.deepEqual(pick(STAND_IN, 'claude/default'), ['Default', false]);
  assert.deepEqual(pick(aliases, 'claude/default'), ['Model', true], 'a Default no program resolved yet');
  assert.deepEqual(pick(aliases, 'claude/global.anthropic.claude-opus-5-5[1m]'), ['Opus 5.5 (1M)', false], 'a model the settings name, by its id');
  assert.deepEqual(pick(aliases, 'claude/made-up-model'), ['Model', false], 'one whose id names no Claude model');
  const gateway = [row('default', 'Default', 'claude-opus-5-5'), row('opus', 'Opus', 'opus-gateway-large', 'Opus 4.8 \u00b7 Most capable for complex work')];
  assert.deepEqual(pick(gateway, 'claude/opus'), ['Opus', false], "by the row's name, not the version its line gives");
});

test("the tooltip says Switch model without an effort, and names the ARN of a profile's model", () => {
  assert.equal(C.modelPillTip('Opus 5.5', false, { effort: true }), 'Switch model or effort');
  assert.equal(C.modelPillTip('Default', false, { effort: false }), 'Switch model');
  assert.equal(C.modelPillTip('Default', true, { effort: false }), 'Switch model (Default)', 'on a line of its own, its name');
  assert.equal(C.modelPillTip('abcd1234', false, { address: ARN, effort: true }), `Switch model or effort (${ARN})`);
  assert.equal(C.modelPillTip('abcd1234', true, { address: ARN, effort: false }), `Switch model (${ARN})`, 'the ARN before the name');
  assert.match(PAGE, /pillTipMore = \{ address: pill \? pill\.address : '', effort: !!effort \};\n\s*modelSel\.dataset\.tipBase = loading \? modelSel\.title : C\.modelPillTip\(name, pillOwnRow\(\), pillTipMore\);/);
  assert.match(PAGE, /const tip = C\.modelPillTip\(pillTipName, pillOwnRow\(\), pillTipMore\);/, 'and again when the pointer or the focus reaches it');
});

test('an OpenCode page names its model as before, by the list\'s name or its id', () => {
  const list = [{ id: 'amazon-bedrock/model-a', name: 'Model A', vendor: 'Amazon Bedrock' }];
  assert.equal(page({ agent: 'OpenCode', list, current: 'amazon-bedrock/model-a' }).name, 'Model A');
  const other = page({ agent: 'OpenCode', list, current: 'amazon-bedrock/model-b' });
  assert.deepEqual([other.name, other.card, other.unknown], ['amazon-bedrock/model-b', 'amazon-bedrock/model-b', false]);
});
