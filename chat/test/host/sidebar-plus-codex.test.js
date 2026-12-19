// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with New Conversation set to start Codex: the chat sidebar's + (agentTower.chat.sidebarNewSession)
 * on the empty sidebar's own page for a new Codex conversation keeps that page as it is, as Codex's New chat leaves its
 * own new chat: no other conversation is made, no thread started, no tab opened, the page not drawn again and the
 * draft of its box kept; the page is told to give its box the keyboard. Codex here is the stand-in app-server
 * (test/fake-codex-app-server.js), whose requests are logged.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const REPO = path.join(ROOT, '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sidebar-plus-codex-'));
const CODEX_HOME = path.join(HOME, 'codex');
fs.mkdirSync(CODEX_HOME);
const LOG = path.join(HOME, 'requests.jsonl');
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
control.state.config['agentTower.chat.codex.channels'] = [{ name: 'Test', program: process.execPath, args: [path.join(REPO, 'test', 'fake-codex-app-server.js')],
  env: { FAKE_CODEX_LOG: LOG, CODEX_HOME } }];
control.state.config['agentTower.chat.engine'] = 'codex';
const extension = require('../../index');
test.after(() => extension.deactivate());

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); }, keys: () => [...m.keys()] });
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
const requests = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

test("the sidebar's + on its own page for a new Codex conversation keeps the page, its draft and its box, and gives the box the keyboard", async () => {
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(HOME), name: 'home', index: 0 }];
  const api = extension.activate(context);
  await api.test.registered;
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  const viewId = api.test.sidebar().viewId;
  const view = control.view();
  control.state.views[viewId].provider.resolveWebviewView(view);
  const id = await until(() => api.test.sidebar().standby);
  assert.ok(id, 'the empty sidebar shows a new Codex conversation of its own');
  assert.ok(await until(() => api.test.chatPages().includes(id)), 'its page is open in the view');
  view.fromPage({ type: 'ready' });
  view.fromPage({ type: 'draftKept', text: 'words in the box' });
  assert.ok(await until(() => api.test.keptDraft(id) === 'words in the box'), 'the window keeps what its box holds');
  const html = view.webview.html;
  const pages = api.test.chatPages();
  const made = api.test.pagesMade(id);
  const from = view.webview.posted.length;
  const asked = requests().length;

  assert.strictEqual(await control.state.handlers['agentTower.chat.sidebarNewSession'](), true, 'the + answers that the sidebar has a new conversation');
  assert.deepStrictEqual([api.test.sidebar().current, api.test.sidebar().standby], [id, id], 'the same conversation, still the empty sidebar\'s own');
  assert.deepStrictEqual(api.test.chatPages(), pages, 'no other conversation is made');
  assert.deepStrictEqual([view.webview.html === html, api.test.pagesMade(id), opened], [true, made, []], 'the page is not drawn again, and no tab opens');
  assert.strictEqual(api.test.keptDraft(id), 'words in the box', 'its draft is kept');
  assert.ok(await until(() => view.webview.posted.slice(from).some((m) => m && m.type === 'focus')), 'the page is told to give its box the keyboard');
  assert.strictEqual(view.webview.posted.slice(from).some((m) => m && m.type === 'clearBox'), false, 'and not to empty it');
  assert.deepStrictEqual(requests().slice(asked).filter((r) => r.method === 'thread/start'), [], 'no thread is started');
});
