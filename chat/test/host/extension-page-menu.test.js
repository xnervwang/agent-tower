// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands of the chat page's right-click menu on a link and on words selected in a reply (chat/index.js), run with
 * the page's data-vscode-context as their argument: Copy Link, Open in Integrated Browser, Reveal in Explorer View,
 * Quote Reply Text and Ask Side Question About Reply Text, the last three on the chat page the menu was opened on.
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

const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await settle(30);
  }
};

test("Reveal in Explorer View, Quote Reply Text and Ask Side Question act on the chat page the menu was opened on: a tab's, the sidebar's, and of two tabs of one conversation the one the menu names by its kind and then the one in front", async () => {
  await extension.deactivate();
  const api = extension.activate(context, { core });
  try {
    await api.test.registered;
    const run = (c, ctx) => control.state.handlers[`agentTower.chat.${c}`](ctx);
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
    const provider = control.state.editors['agentTower.chat.chat'].provider;
    const tabOf = async (uri, opts) => {
      const panel = control.panel(opts);
      await provider.resolveCustomEditor(provider.openCustomDocument(uri), panel);
      panel.fromPage({ type: 'ready' });
      return panel;
    };
    await run('newConversation');
    const tabUri = opened[opened.length - 1];
    const a = tabUri.path.slice(1).split('/')[0];
    const tab = await tabOf(tabUri);

    const viewId = api.test.sidebar().viewId;
    const view = control.view();
    let built = false;
    control.state.handlers[`${viewId}.focus`] = () => { if (!built) { built = true; control.state.views[viewId].provider.resolveWebviewView(view); } view.show(); };
    await run('newConversationInSidebar');
    const b = await until(() => api.test.sidebar().current);
    assert.ok(b && b !== a, 'a conversation in the sidebar');
    await until(() => view.webview.html.includes('chat.js'));
    view.fromPage({ type: 'ready' });

    const dir = fs.mkdtempSync(path.join(HOME, 'reveal-'));
    const file = path.join(dir, 'README.md');
    fs.writeFileSync(file, '# a\n');
    const revealed = () => control.state.commands.filter(([c]) => c === 'revealInExplorer').map(([, u]) => u.fsPath);
    const notices = control.state.said.length;
    assert.strictEqual(await run('revealLink', { agentTowerChatSession: a, agentTowerChatLink: true, agentTowerChatFile: true, link: file, path: file, webview: 'agentTower.chat.chat' }), true, 'from a tab');
    assert.strictEqual(await run('revealLink', { agentTowerChatSession: b, agentTowerChatLink: true, agentTowerChatFile: true, link: file, path: file, webview: viewId }), true, 'from the sidebar');
    assert.deepStrictEqual(revealed(), [file, file], 'the Explorer shows the file');
    assert.deepStrictEqual(control.state.said.slice(notices), [], 'with no error');
    assert.strictEqual(await run('revealLink', { agentTowerChatSession: a, path: path.join(dir, 'gone.md'), webview: 'agentTower.chat.chat' }), false);
    await until(() => control.state.said.length > notices);
    assert.deepStrictEqual(control.state.said.slice(notices).map(({ kind, message }) => [kind, message]),
      [['warning', 'Couldn’t find gone.md. It may have been moved or deleted.']], 'a file that is gone is said so, as the Claude Code panel says it');

    const quotes = (p) => p.webview.posted.filter((m) => m.type === 'quote' || m.type === 'askAbout').map(({ now, ...m }) => m);
    assert.strictEqual(await run('quoteSelection', { agentTowerChatSession: a, agentTowerChatReplySelected: true, text: 'simple habit', webview: 'agentTower.chat.chat' }), true);
    assert.strictEqual(await run('askAboutSelection', { agentTowerChatSession: b, agentTowerChatReplySelected: true, text: 'one rule', webview: viewId }), true);
    assert.deepStrictEqual(quotes(tab), [{ type: 'quote', text: 'simple habit' }], "the tab's page has the quote");
    assert.deepStrictEqual(quotes(view), [{ type: 'askAbout', text: 'one rule' }], "the sidebar's page has the side question");

    /* The same conversation in a second tab, in front: the quote goes to that one. */
    tab.active = false;
    const second = await tabOf(tabUri, { active: true });
    assert.strictEqual(await run('quoteSelection', { agentTowerChatSession: a, agentTowerChatReplySelected: true, text: 'second', webview: 'agentTower.chat.chat' }), true);
    assert.deepStrictEqual(quotes(second), [{ type: 'quote', text: 'second' }]);
    assert.deepStrictEqual(quotes(tab), [{ type: 'quote', text: 'simple habit' }]);
    fs.rmSync(dir, { recursive: true, force: true });
  } finally {
    await extension.deactivate();
  }
});
