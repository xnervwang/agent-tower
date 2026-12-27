// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend, the engines in the window: the messages a closed window
 * kept for a conversation (src/host/unsent.js) go a moment after the next window starts, to a conversation a chat tab
 * there holds behind another, with no tab brought to the front and no page made. Clicked then, the tab draws the
 * messages and their answers. A tab closed before it is shown lets go of its conversation.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-unsent-start-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
const extension = require('../../index');
/* A model set, so that a conversation with no message yet sends without asking for one. */
control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
const { createUnsent } = require('../../src/host/unsent');
test.after(() => close());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  workspaceState: { get: (k, d) => (memo.has(`w:${k}`) ? memo.get(`w:${k}`) : d), update: async (k, v) => { memo.set(`w:${k}`, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 50)); } };
const uriOf = (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` });
const unsent = createUnsent({ store: () => path.join(HOME, 'storage', 'unsent-messages') });
/* The window closes: deactivate(), then what it subscribed goes, as VS Code disposes it. */
const close = () => {
  extension.deactivate();
  for (const d of context.subscriptions.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
};

/* The rows a page was given, as it holds them after the resets and updates posted to it. */
const rowsOf = (panel) => {
  const rows = [];
  for (const m of panel.webview.posted) {
    if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
    else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
  }
  return rows;
};
const said = (panel) => rowsOf(panel).filter((r) => r.kind === 'user' || r.kind === 'text').map((r) => `${r.kind === 'user' ? '>' : '<'} ${String(r.text || '').trim()}`);

/* Two conversations made in a first window, which then closes. */
async function conversations() {
  extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri.toString()); };
  await control.state.handlers['agentTower.chat.newConversation']();
  await control.state.handlers['agentTower.chat.newConversation']();
  close();
  return opened.map((u) => u.slice('agenttowerchat-session:/'.length).split('/')[0]);
}

test('messages kept for a conversation behind another tab go after the start with no page made, and its page shows them once clicked', async () => {
  const [a, b] = await conversations();
  unsent.save(a, [{ text: 'Say: one' }, { text: 'Say: two' }]);
  unsent.save(b, [{ text: 'Say: three' }]);
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(a), control.chatTab(b)], 0);
  control.state.commands.length = 0;
  const api = extension.activate(context);
  assert.strictEqual(await api.test.startTabs(), true);
  assert.strictEqual(unsent.has(a) || unsent.has(b), false, 'each record is taken');
  const answered = (id) => { const sn = api.test.snapshot(id); return sn && sn.activity === 'stopped' && sn.lastReplyAt > 0 ? sn : null; };
  assert.ok(await until(() => answered(a)), `the first conversation is sent its messages and answers, open here with no page: ${JSON.stringify(api.test.snapshot(a))}`);
  assert.ok(await until(() => answered(b)), 'and so is the second');
  assert.deepStrictEqual(api.test.chatPages(), [], 'no page is made for either');
  assert.deepStrictEqual(control.state.commands.filter(([c]) => c === 'vscode.openWith' || /^workbench\.action\.(openEditorAtIndex|focus\w+EditorGroup)$/.test(c)), [],
    'and no tab is brought to the front');

  /* Clicked, the tab of the first takes it up and draws what it did since it opened. */
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  /* The restored tab's resource lacks the conversation's title, so it is reopened under one that has the title before
     its page is made (src/host/restored-front.js): VS Code opens that tab in its place and resolves it. */
  const panels = [];
  control.state.handlers['_workbench.openWith'] = (uri, viewType, [, opts]) => {
    const g = control.groups[0];
    g.tabs.splice(opts.index, 0, { label: '', input: new vscode.TabInputCustom(uri, viewType), isActive: !opts.inactive, group: g });
    control.tabsChanged();
    const p = control.panel();
    panels.push(p);
    Promise.resolve().then(() => provider.resolveCustomEditor({ uri }, p));
  };
  vscode.window.tabGroups.close = async (tabs) => { control.closeTabs([].concat(tabs)); return true; };
  const restored = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uriOf(a)), restored);
  if (await until(() => /restoredState/.test(restored.webview.html), 2000)) restored.fromPage({ type: 'restoredState', state: null });
  const panel = await until(() => [restored, ...panels].find((p) => /<body data-agent/.test(p.webview.html)));
  assert.ok(panel, 'a tab gets the chat page');
  panel.fromPage({ type: 'ready' });
  const shown = await until(() => { const l = said(panel); return l.includes('> Say: one') && l.includes('> Say: two') && l.includes('< two') ? l : null; });
  assert.ok(shown, `the page shows both messages and their answers: ${JSON.stringify(said(panel))}`);
  assert.deepStrictEqual(api.test.chatPages(), [a]);
  assert.strictEqual(said(panel).filter((x) => x === '> Say: one').length, 1, 'each once');

  /* The tab of the second closes before it is shown: its conversation is let go of. */
  const tabB = control.groups[0].tabs.find((t) => t.input.uri && t.input.uri.path === `/${b}`);
  control.closeTabs([tabB]);
  assert.strictEqual(api.test.snapshot(b), null, 'closing the tab of a conversation open with no page lets go of it');
  assert.ok(api.test.snapshot(a), 'the other stays open with its page');
  panel.dispose();
  close();
});
