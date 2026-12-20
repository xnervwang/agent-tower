// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * These tests run extension.js with the window tests' fake backend and New Conversation set to start Claude Code. On
 * the empty sidebar's own page for a new conversation, the chat sidebar's + (agentTower.chat.sidebarNewSession) keeps
 * that page, as the Claude Code panel's + does: no other conversation is made, no tab opens and the page is not drawn
 * again; the page is told to clear its message box and focus it. Once that conversation has had its first message, the
 * + starts another conversation in the sidebar. New Conversation in the Sidebar from the Command Palette and Ctrl+N in
 * the sidebar behave the same way.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-sidebar-plus-claude-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const sidebarMod = require('../../src/host/chat-sidebar');

const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const memento = (m = new Map()) => ({ m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });

test("the sidebar's + on its own page for a new Claude Code conversation keeps the page and empties its box; after a message the + starts another conversation; New Conversation in the Sidebar and Ctrl+N keep the page too", async () => {
  const extension = require('../../index');
  const context = {
    subscriptions: [],
    secrets: control.secrets,
    extensionPath: ROOT,
    extensionUri: vscode.Uri.file(ROOT),
    globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
    globalState: memento(),
    workspaceState: memento(),
    extension: { packageJSON: { version: '0.0.1' } },
  };
  control.state.config['agentTower.chat.engine'] = 'claude';
  /* A channel that names a program makes Claude Code count as installed (src/host/agent-install.js), so that the + is
     not held by the dialog of an agent not installed; nothing here runs it. */
  control.state.config['agentTower.chat.claude.channels'] = [{ name: 'Stand-in', program: path.join(process.env.AGENT_TOWER_CHAT_HOME, 'claude-never-run'), args: [], env: {} }];
  try {
    const api = extension.activate(context);
    await api.test.registered;
    const viewId = api.test.sidebar().viewId;
    const view = control.view();
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
    control.state.views[viewId].provider.resolveWebviewView(view);
    const id = await until(() => api.test.sidebar().standby);
    assert.ok(id, 'the empty sidebar shows a new Claude Code conversation of its own');
    assert.ok(await until(() => api.test.chatPages().includes(id)), 'its page is open in the view');
    view.fromPage({ type: 'ready' });
    const html = view.webview.html;
    const pages = api.test.chatPages();
    const made = api.test.pagesMade(id);
    const from = view.webview.posted.length;

    assert.strictEqual(await control.state.handlers['agentTower.chat.sidebarNewSession'](), true, 'the + answers that the sidebar has a new conversation');
    assert.deepStrictEqual([api.test.sidebar().current, api.test.sidebar().standby], [id, id], 'the same conversation, still the empty sidebar\'s own');
    assert.deepStrictEqual(api.test.chatPages(), pages, 'no other conversation is made');
    assert.deepStrictEqual([view.webview.html === html, api.test.pagesMade(id), opened], [true, made, []], 'the page is not drawn again, and no tab opens');
    assert.ok(await until(() => view.webview.posted.slice(from).some((m) => m && m.type === 'clearBox')), 'the page is told to clear its box and focus it');
    assert.strictEqual(view.webview.posted.slice(from).some((m) => m && m.type === 'focus'), false, 'and it is told nothing else about the box');

    /* After its first message it is the conversation shown, and the + starts another. */
    view.fromPage({ type: 'send', text: 'hello' });
    assert.deepStrictEqual([api.test.sidebar().current, api.test.sidebar().standby], [id, '']);
    assert.strictEqual(await control.state.handlers['agentTower.chat.sidebarNewSession'](), true);
    const next = await until(() => { const s = api.test.sidebar(); return s.current && s.current !== id ? s.current : ''; });
    assert.ok(next, 'after a message the + starts another conversation in the sidebar');
    assert.strictEqual(control.state.context[sidebarMod.SHOWS], true, 'shown with Close, as a conversation the + starts');

    /* The empty sidebar's own page again: New Conversation in the Sidebar and Ctrl+N there keep it, as the + does. */
    assert.strictEqual(await control.state.handlers['agentTower.chat.closeSidebarConversation'](), true);
    const own = await until(() => { const s = api.test.sidebar(); return s.standby && s.standby !== id ? s.standby : ''; });
    assert.ok(own, 'closed, the sidebar shows a new conversation of its own again');
    assert.ok(await until(() => api.test.chatPages().includes(own)));
    view.fromPage({ type: 'ready' });
    for (const [name, arg] of [['agentTower.chat.newConversationInSidebar'], ['agentTower.chat.newConversationFromPage', { where: 'sidebar' }]]) {
      const before = api.test.chatPages();
      const at = view.webview.posted.length;
      assert.strictEqual(await control.state.handlers[name](arg), true, `${name} answers that the sidebar has a new conversation`);
      assert.deepStrictEqual([api.test.sidebar().current, api.test.sidebar().standby, api.test.chatPages()], [own, own, before], `${name} keeps the sidebar's own page, making no other`);
      assert.ok(await until(() => view.webview.posted.slice(at).some((m) => m && m.type === 'clearBox')), `${name} has the page clear its box`);
    }
  } finally {
    delete control.state.config['agentTower.chat.engine'];
    await extension.deactivate();
  }
});
