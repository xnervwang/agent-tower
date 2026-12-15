// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether a conversation's source lists 'supervise', which lets the Supervisor panel make it a supervisor
 * (src/host/engine-source.js, agenttower-source.js deps.supervises): only while its agent loads the work plan plugin
 * that gives a supervisor its tools, as Codex Plus lists a Codex conversation; read each time the features are.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerAll } = require('../../src/host/engine-source');

function sources(supervises) {
  const registered = [];
  const one = registerAll({
    vscode: { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } },
    core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } },
    backend: { listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => '' },
    manager: { has: () => false, snapshot: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }), get: () => null },
    open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => ['/w'], installed: () => false,
    log: () => {}, env: { CLAUDE_CONFIG_DIR: '/cfg' }, home: '/h',
    supervise: { madeRequest: async () => true }, supervises,
  });
  return { cc: registered.find((s) => s.id === 'claude-code'), cx: registered.find((s) => s.id === 'codex'), dispose: () => one.dispose() };
}

test('a Codex conversation is listed as able to supervise only while its agent loads the work plan plugin, and that is read again', () => {
  let codexLoads = false;
  const t = sources((engine) => (engine === 'codex' ? codexLoads : true));
  assert.deepEqual([t.cc.features.includes('supervise'), t.cx.features.includes('supervise')], [true, false]);
  codexLoads = true;
  assert.equal(t.cx.features.includes('supervise'), true, 'once it loads it, the next read lists it');
  t.dispose();
  const unsaid = sources(undefined);
  assert.deepEqual([unsaid.cc.features.includes('supervise'), unsaid.cx.features.includes('supervise')], [true, true], 'with nothing to say, both are listed');
  unsaid.dispose();
});
