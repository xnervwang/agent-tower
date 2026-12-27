// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: Agent Tower's reveal of a conversation whose chat tab VS
 * Code restored and has not shown since, as after a reload, where the tab has no page and the conversation is not open
 * yet. The source opens that tab where it is, which brings it to the front and builds its page, rather than answering
 * that it shows nothing; a conversation with no tab here is still not shown here.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-reveal-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

const core = {
  version: '1.20.0',
  features: [],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
};

/* Closes tabs as VS Code does. */
const panelOf = new Map();
vscode.window.tabGroups.close = async (tabs) => {
  const list = [].concat(tabs);
  control.closeTabs(list);
  for (const t of list) { const p = panelOf.get(t); if (p) { panelOf.delete(t); p.dispose(); } }
  return true;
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
/* Polls fn until it gives a truthy value, or gives its last value after `ms`: the bound is only there to end a run that
   hangs, as each condition is one the conversation reaches on its own. */
const until = async (fn, ms = 60000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};

test('a chat tab restored and not shown since comes to the front when Agent Tower reveals its conversation', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  await api.test.registered;
  const source = core.sources[0];

  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri, viewType, opts) => { opened.push({ uri, viewType, opts }); return true; };
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const made = await source.runSessionAction('create', [], { where: 'tab' });
  const id = made.results[0].sessionId;
  const panel = control.panel();
  const uri = opened[opened.length - 1].uri;
  await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
  panel.fromPage({ type: 'ready' });
  control.setTabs([control.chatTab(id, uri)]);
  panelOf.set(control.groups[0].tabs[0], panel);
  await api.test.send(id, 'Reply with only the word alpha.');
  assert.ok(await until(() => { const s = api.test.snapshot(id); return s && s.activity === 'stopped' && s.lastReplyAt; }), 'the first reply ended');
  assert.deepStrictEqual((await source.runSessionAction('close', [id], {})).results, [{ sessionId: id, outcome: 'done' }]);
  await until(() => !api.test.snapshot(id));
  assert.strictEqual(api.test.snapshot(id), null, 'this window let go of it');

  /* As after a reload: its tab is back behind another, with no page, and the conversation is not open here. */
  control.setTabs([control.fileTab('/w/notes.txt'), control.chatTab(id, uri)], 0);
  const tab = control.groups[0].tabs[1];
  opened.length = 0;
  assert.strictEqual(await source.reveal(id), true, 'Agent Tower is told the conversation is in front');
  assert.deepStrictEqual(opened.map((o) => [o.uri, o.viewType, o.opts.viewColumn, o.opts.preview]), [[tab.input.uri, 'agentTower.chat.chat', 1, false]],
    'its own tab is opened where it is, which brings it to the front and builds its page, and no second tab is made');
  assert.deepStrictEqual(control.groups[0].tabs.map((t) => t.label), ['notes.txt', 'chat'], 'the tabs are the same ones');

  /* With no tab of it here it is not shown here, for Agent Tower to ask the other windows. */
  control.setTabs([control.fileTab('/w/notes.txt')], 0);
  opened.length = 0;
  assert.strictEqual(await source.reveal(id), false);
  assert.strictEqual(opened.length, 0, 'nothing is opened');
  extension.deactivate();
});
