// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages' sources in Agent Tower's own window tests: with AGENT_TOWER_CHAT_TEST_SOURCES_OFF the pages hold none
 * of the ids 'opencode', 'claude-code' and 'codex' once they have started, so that the tests' stand-ins register them;
 * the test handle's start() registers the pages' own, and dispose() gives them up again, also the OpenCode source's
 * registration that arrives after it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-off-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_TEST_SOURCES_OFF = '1';
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => { extension.deactivate(); delete process.env.AGENT_TOWER_CHAT_TEST_SOURCES_OFF; });

/* Agent Tower with what registering sources uses: the ids registered now. */
const held = new Map();
const core = {
  version: '1.13.0',
  features: [],
  registerSource(s) {
    if (held.has(s.id)) return { accepted: false, code: 'duplicate', reason: `a source with the id "${s.id}" is registered already` };
    const registration = { dispose() { if (held.get(s.id) === registration) held.delete(s.id); } };
    held.set(s.id, registration);
    return { accepted: true, code: '', reason: '', registration };
  },
};
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};

test('with the sources off the pages hold no id once started; start() registers theirs and dispose() gives them up', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  await new Promise((r) => setTimeout(r, 50));
  assert.deepStrictEqual([...held.keys()], [], 'started, the pages hold none of the ids, the OpenCode source\'s late registration given up too');
  assert.strictEqual(api.test.openCodeSource.start(), true);
  assert.strictEqual(api.test.engineSources.start(), true);
  assert.deepStrictEqual([...held.keys()].sort(), ['claude-code', 'codex', 'antigravity', require('../../src/host/agenttower-source').ID].sort(), 'start() registers the pages\' own sources');
  api.test.openCodeSource.dispose();
  api.test.engineSources.dispose();
  assert.deepStrictEqual([...held.keys()], [], 'and dispose() gives them up');
});
