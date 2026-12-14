// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages in a window where Claude Code Plus and Codex Plus are installed too: they register their own Claude
 * Code and Codex sources, write this window's entry in both agents' plan folders, and keep the session list's Claude
 * Code conversations from Claude Code's transcript cleanup, as in a window without those extensions.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-beside-plus-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
process.env.CLAUDE_CONFIG_DIR = path.join(HOME, '.claude');
process.env.CODEX_HOME = path.join(HOME, '.codex');
for (const d of [process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME]) fs.mkdirSync(d, { recursive: true });
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
for (const id of ['xnervwang.claude-code-plus', 'xnervwang.codex-plus']) {
  const dir = path.join(HOME, 'extensions', id);
  fs.mkdirSync(dir, { recursive: true });
  control.state.extensions.set(id, { id, extensionPath: dir, isActive: true, packageJSON: { name: id.split('.')[1], version: '1.0.0' } });
}
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  deletionListeners: 0,
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  onDidChangeSessionDeletionDue() { core.deletionListeners += 1; return { dispose() {} }; },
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
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test('with Claude Code Plus and Codex Plus installed, the chat pages keep their Claude Code and Codex sources', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  const ids = await until(() => { const l = core.sources.map((s) => s.id); return l.includes('claude-code') && l.includes('codex') ? l : null; });
  assert.ok(ids, `both sources are registered: ${core.sources.map((s) => s.id).join(', ')}`);
  const own = require('../../src/shared/window-entries').fileName(process.pid, require('../../src/claude-workplan/pythons').ownDomain());
  const entry = (home) => path.join(home, 'plugins', 'data', 'agent-work-plan-agent-tower', 'windows', own);
  for (const home of [process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME]) {
    assert.ok(await until(() => fs.existsSync(entry(home))), `this window's entry is in ${path.basename(home)}'s plan folder`);
  }
  assert.strictEqual(core.deletionListeners, 1, 'the Claude Code transcripts the list keeps are kept from the cleanup');
});
