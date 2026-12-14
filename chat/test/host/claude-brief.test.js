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

test('the window gives the Claude Code source its plugin\'s plan and brief switches', () => {
  assert.match(INDEX, /brief: \(engine\) => \{ if \(engine !== 'claude'\) return false; const v = claudePlan\.values\(\); return v\.enabled === true && v\.brief === true; \},/);
});
