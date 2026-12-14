// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: a new conversation's tab in front, once its first turn ends
 * and it has a title, and again once it is renamed. From VS Code 1.106 a tab shows the title its panel gives and VS Code
 * keeps it for the next window, so the tab stays: its page's HTML is set once, the panel takes the title, and the page
 * hears of it in a message. Before 1.106 a tab is named after its resource alone, so the tab is opened again under the
 * title and the old one closes.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-first-turn-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => extension.deactivate());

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
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* A panel that counts each time its page's HTML is set. */
function countedPanel() {
  const panel = control.panel();
  let html = '';
  panel.htmlSets = 0;
  Object.defineProperty(panel.webview, 'html', { get: () => html, set: (v) => { html = v; panel.htmlSets++; } });
  return panel;
}
/* The titles the page heard in its update messages. */
const heardTitles = (panel) => panel.webview.posted.filter((m) => m && m.type === 'update' && m.head).map((m) => m.head.title);

test('the first turn and a rename leave the tab and its page in place where VS Code shows the panel title, and open it again under the title where it does not', async () => {
  control.state.config['agentTower.chat.model'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  await api.test.registered;
  const source = core.sources[0];
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  assert.strictEqual(api.test.retitleTabs(true), true, 'opening a tab again under its title is on');

  /* Starts a conversation and shows it in the tab in front, with its page loaded. */
  const start = async () => {
    const made = await source.runSessionAction('create', [], { where: 'tab' });
    const id = made.results[0].sessionId;
    const uri = opened[opened.length - 1];
    const panel = countedPanel();
    await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
    panel.fromPage({ type: 'ready' });
    control.setTabs([{ label: panel.title, input: new vscode.TabInputCustom(uri, 'agentTower.chat.chat') }]);
    return { id, uri, panel, openedAt: opened.length };
  };
  const firstTurn = async (id) => {
    await api.test.send(id, 'Reply with only the word alpha.');
    return until(() => { const s = api.test.snapshot(id); return s && s.activity === 'stopped' && s.lastReplyAt && s.named ? s.title : null; });
  };
  const reopenedUnder = (since, title) => opened.slice(since).find((u) => u.path.split('/').slice(2).join('/') === title);

  vscode.version = '1.150.0';
  const kept = await start();
  assert.strictEqual(kept.panel.htmlSets, 1, 'the page is built once when the tab opens');
  assert.strictEqual(kept.uri.path.split('/').slice(2).join('/'), 'New conversation', 'the tab opened before the conversation had a title');
  const title = await firstTurn(kept.id);
  assert.ok(title, 'the first turn ends with a title');
  /* The tab is opened again 300 ms after a change, once the page has given its draft or 1.5 s went by. */
  await sleep(2500);
  assert.strictEqual(reopenedUnder(kept.openedAt, title), undefined, 'the tab is not opened again under its title');
  assert.deepStrictEqual(control.state.closedTabs, [], 'and is not closed');
  assert.strictEqual(kept.panel.htmlSets, 1, "its page's HTML was not set again");
  assert.ok(kept.panel.title.includes(title), `the tab shows the title: ${kept.panel.title}`);
  assert.ok(heardTitles(kept.panel).includes(title), 'the page heard the title in an update message');
  await api.test.rename(kept.id, 'Renamed in place');
  await until(() => kept.panel.title.includes('Renamed in place'));
  await sleep(2500);
  assert.ok(kept.panel.title.includes('Renamed in place'), 'a rename reaches the tab');
  assert.ok(heardTitles(kept.panel).includes('Renamed in place'), 'and the page, in an update message');
  assert.strictEqual(reopenedUnder(kept.openedAt, 'Renamed in place'), undefined, 'the renamed tab is not opened again either');
  assert.strictEqual(kept.panel.htmlSets, 1, "its page's HTML is still the one it was built with");

  vscode.version = '1.105.0';
  const older = await start();
  const olderTitle = await firstTurn(older.id);
  const again = await until(() => reopenedUnder(older.openedAt, olderTitle), 5000);
  assert.ok(again, 'before 1.106 the tab is opened again under its title, which its resource then carries');
  assert.strictEqual(again.path.split('/')[1], older.id);
  assert.ok(await until(() => control.state.closedTabs.length === 1, 5000), 'and the old tab closes');
  extension.deactivate();
});
