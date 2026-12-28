// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation opens while Codex has not answered model/list, in a tab as in the sidebar, as Codex's own page
 * opens one: the window's list of the models comes later, and the page lists them once it has. Codex here is the
 * stand-in app-server (test/fake-codex-app-server.js), which holds its answers to model/list until the check lets them go
 * (test/fake-codex/model-hold.js).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { within, WAIT_MS } = require('../hang-guard');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-codex-models-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
const HOLD = path.join(HOME, 'model-list');
fs.writeFileSync(HOLD, 'hold');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_EXTRA: path.join(REPO, 'test', 'fake-codex', 'model-hold.js'), FAKE_CODEX_MODEL_HOLD: HOLD, FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
const extension = require('../../index');
test.after(() => { fs.writeFileSync(HOLD, 'answer'); return within(Promise.resolve(extension.deactivate()), WAIT_MS, 'deactivate()'); });

const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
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
const until = async (fn, ms = WAIT_MS) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const modelLists = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((r) => r.method === 'model/list');
const TAB = '01a2dddd-0000-7000-8000-000000000a01';
/* The one the stand-in's thread/list gives. */
const SIDE = '01a2ffff-0000-7000-8000-000000000001';

test('a Codex conversation opens in a tab and in the sidebar while Codex has not listed its models, and its page lists them once Codex has', async () => {
  const api = extension.activate(context, { core });
  await within(api.test.registered, WAIT_MS, 'the registration with the stand-in Agent Tower (api.test.registered)');
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const isOpen = (id) => api.test.conversations().some((c) => c.sessionId === id);

  const tab = control.chatTab(TAB);
  control.setTabs([tab]);
  const panel = control.panel();
  const opening = provider.resolveCustomEditor(provider.openCustomDocument(tab.input.uri), panel);
  assert.ok(await until(() => isOpen(TAB)), 'the conversation of the tab is open');
  await within(opening, WAIT_MS, "the Codex conversation's chat tab, opening (resolveCustomEditor)");
  assert.ok(modelLists().length >= 1, 'Codex was asked for its models');
  assert.strictEqual(fs.readFileSync(HOLD, 'utf8'), 'hold', 'and has not answered');

  /* The sidebar's view, built, and a conversation opened there from the session list, as a row picked on the sidebar's
     home page is (src/host/chat-sidebar.js open). */
  const viewId = api.test.sidebar().viewId;
  control.state.views[viewId].provider.resolveWebviewView(control.view());
  const codex = await until(() => core.sources.find((s) => s.id === 'codex'));
  assert.ok(codex, 'the Codex source is registered');
  /* The stand-in's conversations are in /w, which the engine lists as a path of this system (C:\w on Windows), as
     Agent Tower gives the window's folders (src/session-list.js folders). */
  const rows = await within(codex.listSessions({ folders: [path.resolve('/w')] }), WAIT_MS, "the Codex source's session list");
  assert.ok(rows.sessions.some((r) => r.sessionId === SIDE), 'the session list has the conversation picked');
  const shown = codex.runSessionAction('open', [SIDE], { where: 'sidebar' });
  assert.ok(await until(() => isOpen(SIDE)), 'the conversation picked in the sidebar is open');
  assert.strictEqual(api.test.sidebar().current, SIDE, 'and the sidebar shows it');
  assert.strictEqual(fs.readFileSync(HOLD, 'utf8'), 'hold', 'while Codex still has not answered');
  assert.deepStrictEqual((await within(shown, WAIT_MS, "the Codex source's open action for the sidebar")).results.map((r) => r.outcome), ['done']);

  /* Codex answers: the tab's page, loaded, lists the models. */
  panel.fromPage({ type: 'ready' });
  fs.writeFileSync(HOLD, 'answer');
  const listed = await until(() => panel.webview.posted.find((m) => m && m.type === 'models' && Array.isArray(m.models) && m.models.length));
  assert.ok(listed, 'the page lists the models once Codex has');
  assert.deepStrictEqual(listed.models.map((m) => m.id), ['codex/gpt-test', 'codex/gpt-other'], 'Codex\'s models, the hidden one left out');
});
