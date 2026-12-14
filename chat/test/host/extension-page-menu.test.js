// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands of the chat page's right-click menu on a link and on words selected in a reply (chat/index.js), run with
 * the page's data-vscode-context as their argument: Copy Link, Open in Integrated Browser, Reveal in Explorer View and
 * Quote Reply Text.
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
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-menu-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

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

/* Agent Tower with just what these commands use of it. */
const grouped = [];
const core = { version: '1.13.0', features: [], registerSource() { return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  addToGroup: async (sourceId, sessionId) => { grouped.push([sourceId, sessionId]); return 'done'; } };

test('Copy Link copies the link, Open in Integrated Browser falls back to the Simple Browser, and a conversation not open here is left alone', async () => {
  extension.activate(context, { core });
  const run = (c, ctx) => control.state.handlers[`agentTower.chat.${c}`](ctx);
  const copied = [];
  vscode.env.clipboard.writeText = async (t) => { copied.push(t); };
  assert.strictEqual(await run('copyLink', { agentTowerChatSession: 'ses_x', agentTowerChatLink: true, link: 'https://example.com/a' }), true);
  assert.deepStrictEqual(copied, ['https://example.com/a']);
  assert.strictEqual(await run('copyLink', {}), false);

  control.state.handlers['workbench.action.browser.open'] = () => { throw new Error("command 'workbench.action.browser.open' not found"); };
  const shown = [];
  control.state.handlers['simpleBrowser.show'] = (url) => { shown.push(url); };
  assert.strictEqual(await run('openLinkInBrowser', { link: 'https://example.com/b' }), true);
  assert.deepStrictEqual(shown, ['https://example.com/b']);
  const tried = control.state.commands.filter(([c]) => c === 'workbench.action.browser.open' || c === 'simpleBrowser.show').map(([c, url]) => [c, url]);
  assert.deepStrictEqual(tried, [['workbench.action.browser.open', 'https://example.com/b'], ['simpleBrowser.show', 'https://example.com/b']], 'the integrated browser first');
  assert.strictEqual(await run('openLinkInBrowser', { link: 'file:///etc/passwd' }), false, 'only a web link');

  assert.strictEqual(await run('revealLink', { agentTowerChatSession: 'ses_none', path: 'a.txt' }), false);
  assert.strictEqual(await run('quoteSelection', { agentTowerChatSession: 'ses_none', text: 'words' }), false);

  assert.strictEqual(await run('addToGroup', { agentTowerChatSession: 'ses_abc' }), true);
  assert.deepStrictEqual(grouped, [[require('../../src/host/agenttower-source').ID, 'ses_abc']], 'Add to Group goes to Agent Tower with the conversation and the source it is listed under');
});
