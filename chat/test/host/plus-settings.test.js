// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code Plus's settings carried over to the chat pages' own (src/host/plus-settings.js): which, from which of its
 * three prefixes, only into settings the user has not set, and each once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { takePlusSettings, TAKEN, KEPT } = require('../../src/host/plus-settings');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));
const INDEX = fs.readFileSync(path.join(ROOT, 'chat', 'index.js'), 'utf8');

function fake(user) {
  const writes = [];
  const memo = new Map();
  const vscode = {
    ConfigurationTarget: { Global: 1 },
    workspace: { getConfiguration: () => ({
      inspect: (k) => ({ key: k, globalValue: user[k] }),
      update: async (k, v, target) => { if (k === 'agentTower.chat.cost') throw new Error('read-only'); writes.push([k, v, target]); user[k] = v; },
    }) },
  };
  const state = { get: (k) => memo.get(k), update: async (k, v) => { memo.set(k, v); } };
  return { vscode, state, writes, memo, user };
}

test('every setting it carries over is one of the chat pages\', of the same type', () => {
  for (const [from, to] of Object.entries(TAKEN)) assert.ok(PROPS[to], `${from} -> ${to}`);
  const types = Object.values(TAKEN).map((k) => PROPS[k].type);
  assert.ok(types.every((t) => ['boolean', 'string', 'integer', 'number'].includes(t)));
});

test('a setting chosen in Claude Code Plus is carried over unless the user set the chat pages\' own; Claude Code Plus keeps its value', async () => {
  const f = fake({ 'claudeCodePlus.show.timestamps': false, 'claudeCodePlus.foldedMessageLines': 3, 'claudeCodePlus.userMessageColor': '#00ffff',
    'agentTower.chat.userMessageColor': '#ff0000', 'claudeCodeExtras.show.toc': false, 'claudeCodePlus.show.footerMute': false,
    'claudeCodeWorkPlan.workPlanOfferMinTurns': 7, 'claudeCodePlus.workPlanOfferMinTurns': 5, 'claudeCodePlus.enabled': false });
  const done = await takePlusSettings(f);
  assert.deepEqual(done.map(([from, to, v]) => [from, to, v]), [
    ['claudeCodePlus.foldedMessageLines', 'agentTower.chat.foldedMessageLines', 3],
    ['claudeCodePlus.workPlanOfferMinTurns', 'agentTower.chat.workPlanOfferMinTurns', 5],
    ['claudeCodePlus.show.timestamps', 'agentTower.chat.timestamps', false],
    ['claudeCodeExtras.show.toc', 'agentTower.chat.conversationNavigation', false],
    ['claudeCodePlus.show.footerMute', 'agentTower.chat.chimeButton', false],
  ], 'its newest name wins over the older ones; one the user set here is left; one with no counterpart is not carried');
  assert.equal(f.user['agentTower.chat.userMessageColor'], '#ff0000');
  assert.equal(f.user['claudeCodePlus.show.timestamps'], false, 'Claude Code Plus\'s own value stays');
  assert.ok(f.writes.every(([, , t]) => t === 1), 'written to the user\'s settings');
  assert.ok(f.memo.get(KEPT).includes('agentTower.chat.userMessageColor'), 'one the user had set counts as taken');
});

test('each is carried over once: a setting put back to its default afterwards stays there', async () => {
  const f = fake({ 'claudeCodePlus.show.timestamps': false });
  await takePlusSettings(f);
  delete f.user['agentTower.chat.timestamps'];
  assert.deepEqual(await takePlusSettings(f), []);
  assert.equal('agentTower.chat.timestamps' in f.user, false);
  f.user['claudeCodePlus.show.cost'] = false;
  const later = await takePlusSettings(f);
  assert.deepEqual(later, [], 'a write that fails is not counted');
  assert.equal(f.memo.get(KEPT).includes('agentTower.chat.cost'), false, 'and is tried again next time');
});

test('the chat pages carry them over at activation, and nothing it reads breaks it', async () => {
  assert.match(INDEX, /takePlusSettings\(\{ vscode, state: context\.globalState, log \}\)\.catch\(\(\) => \{\}\);/);
  const broken = { vscode: { workspace: { getConfiguration: () => { throw new Error('no settings'); } } }, state: { get: () => undefined, update: async () => {} } };
  assert.deepEqual(await takePlusSettings(broken), []);
});
