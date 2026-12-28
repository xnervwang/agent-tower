// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code source lists 'brief' while Claude Code's plugin keeps one (deps.brief, from the token mode and
 * agentTower.chat.conversationBrief), so that the Conversations view shows where a Claude Code conversation stands
 * when its row is clicked, as for an OpenCode one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { registerAll } = require('../../src/host/engine-source');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

function sources(brief) {
  const registered = [];
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
    manager: { has: () => false, snapshot: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) },
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => [], installed: () => false,
    log: () => {}, env: {}, home: '/h', ...(brief ? { brief } : {}),
  });
  const of = (id) => registered.find((s) => s.id === id).features.includes('brief');
  const out = [of('claude-code'), of('codex')];
  one.dispose();
  return out;
}

test('the Claude Code source lists brief while the plugin keeps one, and follows it as it changes', () => {
  let on = true;
  const asked = [];
  const brief = (engine) => { asked.push(engine); return engine === 'claude' && on; };
  assert.deepEqual(sources(brief), [true, false]);
  on = false;
  assert.deepEqual(sources(brief), [false, false], 'read each time the features are');
  assert.ok(asked.includes('claude') && asked.includes('codex'), 'each source asks for its own agent');
  assert.deepEqual(sources(null), [false, false], 'without the dependency there is none');
  assert.deepEqual(sources(() => { throw new Error('x'); }), [false, false], 'nor when it throws');
});

test('the window gives the Claude Code, Codex and Antigravity sources their plugins\' plan and brief switches', () => {
  assert.match(INDEX, /brief: \(engine\) => require\('\.\/src\/host\/plan-brief'\)\.keepsBrief\(engine, \{ claudePlan, codexPlan,\s+settingsValues: require\('\.\.\/src\/engines\/codex\/plugin'\)\.settingsValues, antigravityPlan \}\),/);
});

test('an Antigravity conversation keeps a brief while the values written for its plugin turn the plan and the brief on', () => {
  const { keepsBrief } = require('../../src/host/plan-brief');
  let v = { enabled: true, brief: true };
  const antigravityPlan = { values: () => v };
  const of = () => keepsBrief('antigravity', { claudePlan: { values: () => ({}) }, codexPlan: {}, settingsValues: () => ({}), antigravityPlan });
  const was = of();
  v = { enabled: true, brief: false };
  const noBrief = of();
  v = { enabled: false, brief: true };
  assert.deepEqual([was, noBrief, of(), keepsBrief('antigravity', {})], [true, false, false, false]);
});

test('a Codex conversation keeps a brief while Codex\'s plugin is written the plan and the brief on', () => {
  const { keepsBrief } = require('../../src/host/plan-brief');
  const { settingsValues } = require('../../../src/engines/codex/plugin');
  let s = { mode: 'custom', workPlan: true, conversationBrief: true };
  let from = [];
  const codexPlan = { settings: () => s, plansFrom: () => from };
  const claudePlan = { values: () => ({ enabled: true, brief: false }) };
  const of = (engine) => keepsBrief(engine, { claudePlan, codexPlan, settingsValues });
  assert.equal(of('codex'), true, 'both on in Custom');
  assert.equal(of('claude'), false, 'Claude Code keeps its own switches');
  assert.equal(of('opencode'), false);
  s = { mode: 'custom', workPlan: true, conversationBrief: false };
  assert.equal(of('codex'), false, 'the brief off');
  s = { mode: 'custom', workPlan: false, conversationBrief: true };
  assert.equal(of('codex'), false, 'the plan off');
  s = { mode: 'interface', workPlan: true, conversationBrief: true };
  assert.equal(of('codex'), false, 'Interface features keeps no plan');
  s = { mode: 'custom', workPlan: true, conversationBrief: true };
  from = ['/other/copy'];
  assert.equal(of('codex'), false, 'none while another copy keeps the plans');
});
