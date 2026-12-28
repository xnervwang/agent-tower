// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension hands Agent Tower's Show Status its backend's engines (core.offerStatus, src/host.js), which ask the
 * Codex engine for its lines (src/engine-status.js).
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-status-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* Codex's one channel names a program that is not there, so listing starts no codex app-server. */
const NO_CODEX = path.join(HOME, 'no-codex', 'codex');
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Codex', program: NO_CODEX }];
const extension = require('../../index');
const engineStatus = require('../../../src/engine-status');
test.after(() => extension.deactivate());

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });

/* Agent Tower with only what this check needs: the source registers, and the chat pages offer Show Status a part. */
const offered = [];
const core = {
  version: '1.13.0',
  features: [],
  registerSource() { return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  offerStatus(part) {
    const entry = { part, disposed: false };
    offered.push(entry);
    const d = { dispose: () => { entry.disposed = true; } };
    entry.disposable = d;
    return d;
  },
};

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

test('Show Status gets the Codex engine of the chat pages\' backend', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  assert.strictEqual(offered.length, 1, 'the chat pages offer Show Status their engines once');
  const { part, disposable } = offered[0];
  assert.strictEqual(typeof part.engine, 'function');
  assert.ok(context.subscriptions.includes(disposable), 'and take the offer back with the window');
  await api.test.sessions();
  assert.strictEqual(part.started(), true, 'once the backend has listed, its engines are made');
  const codex = part.engine('codex');
  assert.ok(codex && typeof codex.statusRows === 'function', 'and the Codex engine is the one with statusRows()');
  const lines = await engineStatus.engineLines(part, { waitMs: 10000 });
  assert.match(lines[0] || '', /^Claude Code: /, 'Claude Code\'s lines come first');
  assert.match(lines.find((l) => l.startsWith('Codex')) || '', /^Codex program: /, 'then Codex\'s, first with the codex program');
  assert.ok(lines.includes(`Codex channel "Codex" (default): no app-server started in this window; it would run ${NO_CODEX} app-server with CODEX_HOME ${path.join(os.homedir(), '.codex')}`),
    'and say what the channel would start, since asking starts nothing');
  assert.strictEqual(part.engine('nothing'), null, 'an engine the backend has not loaded is null');
  const own = lines.filter((l) => /^Codex work plan[:,]|^Codex plans:/.test(l));
  assert.deepStrictEqual(own.map((l) => l.split(':')[0]), ['Codex work plan', 'Codex work plan, to fix first', 'Codex work plan, the hooks start', 'Codex plans'],
    'after the engine\'s lines, the window\'s lines of the Codex work plan: who looks after it, what to fix first, the launcher its hooks start and the plans folder');
  assert.ok(own[3].includes(path.join('plugins', 'data', 'agent-work-plan-')), own[3]);
});
