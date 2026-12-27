// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend, the engines in the window: a message a closed window kept
 * goes after the start to a conversation whose chat tab is behind another, and is answered with no page made. When the
 * tab is clicked later, its page writes the answer at the time it came, not at the time the page was made: the events
 * kept for the page (src/host/late-events.js) carry the time each one came, also those an engine gives without one.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-unsent-times-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
const extension = require('../../index');
control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
const { createUnsent } = require('../../src/host/unsent');
const { keepLate } = require('../../src/host/late-events');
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
const close = () => {
  extension.deactivate();
  for (const d of context.subscriptions.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
};
const rowsOf = (panel) => {
  const rows = [];
  for (const m of panel.webview.posted) {
    if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
    else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
  }
  return rows;
};

test('the page of a tab clicked after its kept message was answered writes the answer at the time it came', async () => {
  extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri.toString()); };
  await control.state.handlers['agentTower.chat.newConversation']();
  close();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];

  unsent.save(id, [{ text: 'Say: late' }]);
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(id)], 0);
  const api = extension.activate(context);
  assert.strictEqual(await api.test.startTabs(), true);
  const answered = await until(() => { const s = api.test.snapshot(id); return s && s.activity === 'stopped' && s.lastReplyAt > 0 ? s : null; });
  assert.ok(answered, 'the kept message is answered with no page made');
  assert.deepStrictEqual(api.test.chatPages(), [], 'no page is made');
  const doneBy = Date.now();
  /* The user clicks the tab a while later. */
  await new Promise((r) => setTimeout(r, 400));
  const shownAt = Date.now();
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
  await provider.resolveCustomEditor(provider.openCustomDocument(uriOf(id)), restored);
  if (await until(() => /restoredState/.test(restored.webview.html), 2000)) restored.fromPage({ type: 'restoredState', state: null });
  const panel = await until(() => [restored, ...panels].find((p) => /<body data-agent/.test(p.webview.html)));
  assert.ok(panel, 'a tab gets the chat page');
  panel.fromPage({ type: 'ready' });
  const reply = await until(() => rowsOf(panel).find((r) => r.kind === 'text' && String(r.text || '').trim() === 'late'));
  assert.ok(reply, `the page shows the answer: ${JSON.stringify(rowsOf(panel).map((r) => [r.kind, r.text]))}`);
  assert.ok(reply.at <= doneBy && reply.at < shownAt, `the answer is written at the time it came (${reply.at}), not when the page was made (${shownAt})`);
  panel.dispose();
  close();
});

test('keepLate: an event kept without a time gets the time it came; one with a time keeps it', () => {
  const subs = new Set();
  const conv = { on: (fn) => { subs.add(fn); return () => subs.delete(fn); } };
  let clock = 1000;
  keepLate(conv, { now: () => clock });
  for (const fn of subs) fn({ type: 'text', delta: 'a' });
  clock = 2000;
  for (const fn of subs) fn({ type: 'turnEnd', at: 1500 });
  for (const fn of subs) fn({ type: 'text', delta: 'b', at: 'not a time' });
  assert.deepStrictEqual(conv.takeLate(), [{ type: 'text', delta: 'a', at: 1000 }, { type: 'turnEnd', at: 1500 }, { type: 'text', delta: 'b', at: 2000 }]);
  assert.deepStrictEqual(conv.takeLate(), [], 'taken once');
});
