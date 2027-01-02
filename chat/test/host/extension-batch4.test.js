// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: a chat page gets the conversations it may link to, and a
 * click on one opens it. Closing a chat tab stores no list of this extension's own, and Agent Tower's list deletes a
 * closed conversation.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext4-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');

const store = new Map();
const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); } });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(store),
  extension: { packageJSON: { version: '0.0.1' } },
};
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));
/* A check that fails before its own deactivate() would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());

test('through extension.js: a chat page\'s links to other conversations, and deleting a closed conversation from the list', async () => {
  const api = extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  await control.state.handlers['agentTower.chat.newConversation']();
  const idOf = (u) => u.slice('agenttowerchat-session:/'.length).split('/')[0];
  const [a, b] = opened.map(idOf);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${a}` })), panel);

  /* The page is sent every conversation it may link to, and is told which one is its own so that it leaves that one out. */
  panel.fromPage({ type: 'ready' });
  await settle(80);
  const sent = panel.webview.posted.filter((m) => m.type === 'conversations').pop();
  assert.ok(sent, 'a conversations message');
  assert.deepStrictEqual(sent.self, { sourceId: 'opencode', sessionId: a });
  assert.deepStrictEqual(sent.list.map((c) => c.sessionId).sort(), [a, b].sort());
  assert.ok(sent.list.every((c) => c.sourceId === 'opencode' && c.label === 'OpenCode'));
  assert.deepStrictEqual(api.test.links().map((c) => c.sessionId).sort(), [a, b].sort());

  /* A click on a conversation no other window holds opens it in this window. */
  const before = opened.length;
  panel.fromPage({ type: 'openConversation', sourceId: 'opencode', sessionId: b });
  await settle();
  assert.deepStrictEqual(opened.slice(before).map(idOf), [b]);
  /* One open here comes to the front. */
  const shown = panel.revealed;
  panel.fromPage({ type: 'openConversation', sourceId: 'opencode', sessionId: a });
  await settle();
  assert.strictEqual(panel.revealed, shown + 1);

  /* Agent Tower keeps Recently closed for every agent, so closing the tab stores nothing here. */
  const tabA = control.chatTab(a);
  control.setTabs([tabA, control.chatTab(b)]);
  const [t0] = control.groups[0].tabs;
  panel.dispose();
  control.closeTabs([t0]);
  assert.strictEqual(store.has('agentTower.chat.recentlyClosed'), false);
  assert.strictEqual(api.test.recent, undefined);

  assert.deepStrictEqual((await api.test.source.runSessionAction('delete', [b], {})).results, [{ sessionId: b, outcome: 'done' }]);
  assert.ok(!(await api.test.sessions()).some((r) => r.id === b), 'OpenCode no longer has it');
  extension.deactivate();
});

test('package.json: the chat pages\' only view is the sidebar\'s, in the secondary side bar or its own container, no list command, and conversation links on by default', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const c = pkg.contributes;
  const chat = (id) => typeof id === 'string' && id.startsWith('agentTower.chat.');
  assert.deepStrictEqual(Object.values(c.views || {}).flat().map((v) => v.id).filter(chat), ['agentTower.chat.sidebar', 'agentTower.chat.sidebarSecondary']);
  /* One of the two shows, as VS Code has a secondary side bar or not. */
  assert.deepStrictEqual(c.views.agentTowerChat.map((v) => [v.type, v.id, v.when]), [['webview', 'agentTower.chat.sidebar', 'agentTower.chat.noSecondarySidebar']]);
  assert.deepStrictEqual(c.views.agentTowerChatSecondary.map((v) => [v.type, v.id, v.when]), [['webview', 'agentTower.chat.sidebarSecondary', '!agentTower.chat.noSecondarySidebar']]);
  assert.deepStrictEqual(c.viewsContainers.activitybar.filter((v) => v.id === 'agentTowerChat').map((v) => v.when), ['agentTower.chat.noSecondarySidebar']);
  assert.deepStrictEqual(c.viewsContainers.secondarySidebar.map((v) => [v.id, v.when]), [['agentTowerChatSecondary', '!agentTower.chat.noSecondarySidebar']]);
  assert.deepStrictEqual((c.viewsWelcome || []).map((w) => w.view).filter(chat), []);
  /* Its title bar has the Claude Code panel's sidebar buttons and no close button of its own, beside VS Code's close. */
  assert.deepStrictEqual((c.menus['view/title'] || []).filter((m) => chat(m.command)).map((m) => m.command),
    ['agentTower.chat.showHistory', 'agentTower.chat.hideHistory', 'agentTower.chat.sidebarNewSession']);
  /* The + reads New Session, as the Claude Code panel's sidebar title bar does, and starts what New Conversation in the Sidebar starts. */
  assert.deepStrictEqual(c.commands.find((x) => x.command === 'agentTower.chat.sidebarNewSession').title, 'New Session');
  assert.deepStrictEqual(c.menus.commandPalette.find((x) => x.command === 'agentTower.chat.sidebarNewSession').when, 'false');
  /* The history button is Claude Code's: Session History, and Hide Session History while its list is open. */
  const button = (id) => { const cmd = c.commands.find((x) => x.command === id); const m = c.menus['view/title'].find((x) => x.command === id); return [cmd.title, cmd.icon, m.group, m.when.includes(' && agentTower.chat.sidebarHistory == open'), m.when.includes(' && agentTower.chat.sidebarHistory != open')]; };
  assert.deepStrictEqual([button('agentTower.chat.showHistory'), button('agentTower.chat.hideHistory')],
    [['Session History', '$(history)', 'navigation@0', false, true], ['Hide Session History', '$(history)', 'navigation@0', true, false]]);
  assert.deepStrictEqual(c.menus.commandPalette.find((x) => x.command === 'agentTower.chat.hideHistory').when, 'false', 'left out of the Command Palette: the history button runs it');
  assert.ok((c.menus['view/title'] || []).filter((m) => chat(m.command)).every((m) => m.when.includes('view == agentTower.chat.sidebar || view == agentTower.chat.sidebarSecondary')));
  assert.deepStrictEqual((c.menus['view/item/context'] || []).map((m) => m.command).filter(chat), []);
  for (const id of ['agentTower.chat.findConversation', 'agentTower.chat.clearRecentlyClosed', 'agentTower.chat.deleteConversation']) {
    assert.ok(!c.commands.some((x) => x.command === id), id);
    assert.ok(!JSON.stringify(c.menus).includes(id), `${id} in no menu`);
  }
  assert.ok(!pkg.activationEvents.some((e) => e.startsWith('onView:agentTower.chat.')));
  assert.strictEqual(c.configuration.properties['agentTower.chat.conversationLinks'].default, true);
});

test("through extension.js: the status bar says a new conversation is starting until its tab opens, and a chat page's /history lists the folder's conversations to open one", async () => {
  extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  control.state.progress.length = 0;
  await control.state.handlers['agentTower.chat.newConversation']();
  assert.deepStrictEqual(control.state.progress, [{ location: vscode.ProgressLocation.Window, title: 'Starting a new OpenCode conversation' }]);
  await control.state.handlers['agentTower.chat.newConversation']();
  const idOf = (u) => u.slice('agenttowerchat-session:/'.length).split('/')[0];
  const [a, b] = opened.slice(-2).map(idOf);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${a}` })), panel);
  panel.fromPage({ type: 'ready' });
  await settle(80);
  const page = panel.webview.posted.filter((m) => m.type === 'commands').pop().page;
  assert.deepStrictEqual(page.find((c) => c.name === 'history'), { name: 'history', description: 'Open another conversation of this folder', icon: 'history' });
  const picks = control.state.picks.length;
  control.state.pickAnswer = (list) => list.find((it) => it.id === b);
  const before = opened.length;
  panel.fromPage({ type: 'pageCommand', name: 'history' });
  /* Listing the conversations asks each agent for its own. */
  for (let i = 0; i < 200 && (control.state.picks.length === picks || opened.length === before); i++) await settle(50);
  control.state.pickAnswer = null;
  assert.strictEqual(control.state.picks.length, picks + 1, 'the conversation picker');
  assert.strictEqual(control.state.picks[picks].opts.title, 'Open a conversation');
  assert.ok(control.state.picks[picks].list.some((it) => it.id === b));
  assert.ok(opened.slice(before).map(idOf).includes(b), 'the one picked opens');
  extension.deactivate();
});
