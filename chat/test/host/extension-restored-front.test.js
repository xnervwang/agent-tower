// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js: after a reload, the chat tab VS Code restored in front, whose resource says "New conversation"
 * while the record of the window's chat tabs (src/host/tab-record.js) has its conversation's title, is reopened under
 * a resource that has the title before its page is made (src/host/restored-front.js). The restored tab gets only a
 * short page that reads the state VS Code saved for it; a tab under the title opens in its place and in front, the
 * restored one closes, and the new tab opens the conversation, once. The saved state for the conversation goes to that
 * tab's page. (The conversation is not one the fake backend has, so the new tab's page says it could not be opened; the
 * window step reload-page-once reads real pages.)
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-restored-front-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');

const STORE = path.join(HOME, 'workspace-storage');
const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  storageUri: vscode.Uri.file(STORE),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  workspaceState: { get: (k, d) => (memo.has(`w:${k}`) ? memo.get(`w:${k}`) : d), update: async (k, v) => { memo.set(`w:${k}`, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
test.after(() => {
  extension.deactivate();
  for (const d of context.subscriptions.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
});

const OC = 'ses_restoredfront0000001';
const VIEW = 'agentTower.chat.chat';
const chatUri = (id, name) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}/${name}` });
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 20));
  }
};
/* A panel that counts each time a page is put in it, but for the page of the opening block alone, which a tab shows
   until it has another (src/ui/opening-splash.js page()): it runs no script. */
function countedPanel() {
  const panel = control.panel();
  let html = '';
  panel.htmlSets = 0;
  Object.defineProperty(panel.webview, 'html', { get: () => html, set: (v) => { html = v; if (!(String(v).includes('<div id="atSplash"') && !String(v).includes('<script'))) panel.htmlSets++; } });
  return panel;
}

test('the restored tab in front gets no chat page: a tab under the conversation\'s title opens in its place and builds the page once', async () => {
  fs.mkdirSync(STORE, { recursive: true });
  fs.writeFileSync(path.join(STORE, 'chat-tabs.json'), JSON.stringify({ format: 1, at: Date.now(), tabs: [
    { sessionId: OC, title: 'Docs for the parser', viewColumn: 1, active: true, engine: 'opencode' },
  ] }));
  const restoredUri = chatUri(OC, 'New conversation');
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(OC, restoredUri)], 1);
  const group = control.groups[0];
  const opened = [], panels = new Map();
  const api = extension.activate(context);
  await api.test.registered;
  const provider = control.state.editors[VIEW].provider;
  control.state.handlers['_workbench.openWith'] = (uri, viewType, [column, opts]) => {
    opened.push({ name: uri.path.split('/').slice(2).join('/'), column, opts });
    const tab = { label: uri.path.split('/').slice(2).join('/'), input: new vscode.TabInputCustom(uri, viewType), isActive: !opts.inactive, isPinned: !!opts.sticky, group };
    if (tab.isActive) { for (const t of group.tabs) t.isActive = false; group.activeTab = tab; }
    group.tabs.splice(opts.index, 0, tab);
    const panel = countedPanel();
    panels.set(String(uri), panel);
    control.tabsChanged();
    Promise.resolve().then(() => provider.resolveCustomEditor({ uri }, panel));
  };
  vscode.window.tabGroups.close = async (tabs) => { control.closeTabs([].concat(tabs)); return true; };
  const restoredPanel = countedPanel();
  await provider.resolveCustomEditor({ uri: restoredUri }, restoredPanel);
  assert.ok(await until(() => /restoredState/.test(restoredPanel.webview.html)), 'the restored tab gets a page that reads its saved state');
  restoredPanel.fromPage({ type: 'restoredState', state: { views: { [OC]: { outline: true } }, draft: 'Half a thought', draftOf: OC } });
  const made = await until(() => panels.get(String(chatUri(OC, 'Docs for the parser'))));
  assert.ok(made, 'a tab under the conversation\'s title opens');
  assert.deepStrictEqual(opened.map((o) => [o.name, o.column, o.opts.index, o.opts.inactive, o.opts.preserveFocus]), [['Docs for the parser', 0, 1, false, false]],
    'in the restored tab\'s group and position, in front and focused');
  assert.ok(await until(() => !group.tabs.some((t) => String(t.input.uri) === String(restoredUri))), 'the restored tab closes');
  assert.ok(await until(() => made.htmlSets === 1), 'the new tab opens the conversation');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepStrictEqual([made.htmlSets, restoredPanel.htmlSets], [1, 1], 'the new tab\'s page and the restored tab\'s short page are each set once');
  assert.deepStrictEqual(group.tabs.map((t) => t.label), ['notes.txt', 'Docs for the parser']);
  /* The conversation does not open on the fake backend, so no page picks up the state kept for it. */
  assert.deepStrictEqual(require('../../src/ui/views-carry').take(OC), { outline: true }, 'the saved state for the conversation waits for its next page');
});
