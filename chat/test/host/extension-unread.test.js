// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: Mark as Unread from a chat tab's menu and from the page's
 * puts the envelope after the tab's title and has Agent Tower's session list mark the row, until the user looks at the
 * conversation again. The rename box starts without the envelope.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-unread-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
const { COLOUR } = require('../../../src/envelope');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

/* Agent Tower with the member the chat pages' Mark as Unread calls. */
const core = {
  version: '1.27.0',
  features: [],
  sources: [],
  marked: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  async markUnread(sourceId, ids) { core.marked.push([sourceId, ids.slice()]); return Object.freeze(ids.slice()); },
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

test('Mark as Unread from a chat tab and from its page', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  await api.test.registered;
  assert.strictEqual(api.test.agentTower.accepted, true);
  const source = core.sources[0];
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const start = async () => {
    const id = (await source.runSessionAction('create', [], { where: 'tab' })).results[0].sessionId;
    const panel = control.panel();
    await provider.resolveCustomEditor(provider.openCustomDocument(opened[opened.length - 1]), panel);
    panel.fromPage({ type: 'ready' });
    return { id, panel, tab: control.chatTab(id) };
  };
  const a = await start();
  const b = await start();
  const run = (...args) => control.state.handlers['agentTower.chat.markUnread'](...args);
  const unread = (p) => p.title.endsWith(COLOUR);

  control.setTabs([a.tab, b.tab], 0);
  assert.strictEqual(unread(a.panel), false);
  assert.strictEqual(await run(a.tab.input.uri), true, "from the tab's menu");
  assert.strictEqual(unread(a.panel), true, 'the envelope after the title of the tab in front');
  assert.strictEqual(unread(b.panel), false, 'and on no other tab');
  assert.deepStrictEqual(core.marked, [[source.id, [a.id]]], "Agent Tower's session list is asked to mark its row");

  control.state.inputAnswer = () => undefined;
  assert.strictEqual(await control.state.handlers['agentTower.chat.renameConversation'](a.id), false);
  const box = control.state.inputs[control.state.inputs.length - 1].value;
  assert.ok(!box.includes(COLOUR) && box.trim() === box, `the rename box starts without the envelope: ${JSON.stringify(box)}`);

  control.setTabs([a.tab, b.tab], 0);
  assert.strictEqual(unread(a.panel), true, 'it stays unread while its tab stays in front');
  control.setTabs([a.tab, b.tab], 1);
  assert.strictEqual(unread(a.panel), true, 'and while another tab is in front');
  control.setTabs([a.tab, b.tab], 0);
  assert.strictEqual(unread(a.panel), false, 'seen once its tab is in front again');

  assert.strictEqual(await run({ webview: 'agentTower.chat.chat' }), true, "from the page's menu");
  assert.strictEqual(unread(a.panel), true, 'the page marks the conversation of the tab in front');
  control.setTabs([a.tab, b.tab], 1);
  control.setTabs([a.tab, b.tab], 0);
  assert.strictEqual(unread(a.panel), false);

  core.marked.length = 0;
  assert.strictEqual(await run(b.tab.input.uri, [a.tab.input.uri, b.tab.input.uri]), true, 'a tab right-clicked among the selected tabs');
  assert.strictEqual(unread(a.panel) && unread(b.panel), true, 'marks all of them');
  assert.deepStrictEqual(core.marked, [[source.id, [a.id, b.id]]]);

  assert.strictEqual(await run(vscode.Uri.file(path.join(HOME, 'notes.txt'))), false, 'nothing for a tab that is not a chat tab');
});
