// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * extension.js with Agent Tower's core in a window with no OpenCode program (missing-opencode-backend.js finds one only
 * once it is under AGENT_TOWER_CHAT_HOME): an agent installed or removed after the first look is found out with no new
 * conversation started, when the window gets the focus back, when VS Code's extensions change and when the core asks
 * for the agents as a menu of them opens (newAgent.onDidWantAgents), which waits for the look. Each time the session
 * list is told, through the source's grey icon (src/host/agent-install.js).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
const focus = new fake.EventEmitter();
const extensionsChanged = new fake.EventEmitter();
vscode.window.onDidChangeWindowState = focus.event;
vscode.extensions.onDidChange = extensionsChanged.event;
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-install-again-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'missing-opencode-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const dl = require('../../src/opencode/download');
const extension = require('../../index');

const settle = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await settle(20); } };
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
/* The core's side: the sources registered, and the looks the core can ask for. */
const wanted = new Set();
const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  newAgent: {
    now: () => '',
    onDidChange: () => ({ dispose() {} }),
    choose() {},
    setDefault() {},
    onDidWantAgents: (fn) => { wanted.add(fn); return { dispose: () => wanted.delete(fn) }; },
  },
};
const grey = (source) => { const icons = source.rowIcons; return !!(icons && icons.missing); };
const install = () => { fs.mkdirSync(path.dirname(dl.executable()), { recursive: true }); fs.writeFileSync(dl.executable(), '#!/bin/sh\n', { mode: 0o755 }); };
const uninstall = () => fs.rmSync(dl.executable(), { force: true });

test('an agent installed or removed later is found out on the focus, an extension change and a menu of the agents', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  const source = api.test.source;
  assert.ok(await until(() => grey(source)), 'the first look gives the session list the grey icon');
  let told = 0;
  source.onDidChangeRowIcons(() => { told++; });

  install();
  await settle(200);
  assert.strictEqual(grey(source), true, 'installing it alone is not looked at: nothing watches the folders');
  focus.fire({ focused: false });
  await settle(200);
  assert.strictEqual(grey(source), true, 'nor is the window losing the focus');
  focus.fire({ focused: true });
  assert.ok(await until(() => !grey(source)), 'the window getting the focus back looks again, and finds it');
  assert.ok(told >= 1, 'and the session list is told');

  uninstall();
  assert.strictEqual(wanted.size, 1, 'the pages give the core their look');
  const before = told;
  await Promise.all([...wanted].map((fn) => fn()));
  assert.strictEqual(grey(source), true, 'asked for the agents, as a menu of them opens, the look is done by the time it resolves, and finds it gone');
  assert.ok(told > before, 'and the session list is told');

  install();
  extensionsChanged.fire();
  assert.ok(await until(() => !grey(source)), 'a change of VS Code\'s extensions looks again, as one can bring an agent\'s program');
});

test.after(() => {
  const d = extension.deactivate();
  return Promise.resolve(d).then(() => fs.rmSync(HOME, { recursive: true, force: true }));
});
