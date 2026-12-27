// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's empty view as a new conversation's page (src/host/chat-sidebar.js `standby`), as the Claude Code
 * panel's sidebar has it: while the conversation is made the view shows the opening block (src/ui/opening-splash.js) of
 * the agent New Conversation starts, then its page with the program waiting for the user and no Close button, keeps it
 * for the next empty view and reload while it has had no message, makes it the conversation shown with its first
 * message, follows a change of the agent New Conversation starts, and draws its home page when no conversation comes;
 * and, through extension.js with the window tests' fake backend, that New Conversation's agent set to Claude Code fills
 * the view this way with no tab and nothing said in the status bar, while one set to another agent leaves the home
 * page.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-standby-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const sidebarMod = require('../../src/host/chat-sidebar');

const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const memento = (m = new Map()) => ({ m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });

/* A sidebar with a stand-in chat editor and a standby whose key() is `choice.key` and whose start() makes ses_n1,
   ses_n2, ... (or gives back `kept` while its key is the key of now), each call recorded. */
function make({ memo = memento(), choice = { key: 'claude' }, hold = null } = {}) {
  const opened = [];
  const starts = [];
  let made = 0;
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ uri: doc.uri, panel }); } };
  const standby = {
    key: () => choice.key,
    engine: () => (choice.key ? 'claude' : ''),
    start: async (kept) => {
      starts.push(kept);
      if (hold) await hold;
      if (!choice.key) return null;
      if (kept && kept.key === choice.key) return kept;
      return { id: `ses_n${++made}`, key: choice.key, at: Date.now() };
    },
  };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo, start: () => {}, standby, log: () => {} });
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { if (!s.built) { s.built = true; s.provider.resolveWebviewView(view); } view.show(); };
  const build = () => { s.built = true; s.provider.resolveWebviewView(view); };
  return { s, view, opened, starts, memo, build, choice };
}
const shows = () => control.state.context[sidebarMod.SHOWS];

test('the empty view shows the opening block first, then the page of a new conversation whose program is waiting, with no Close button', async () => {
  let release = null;
  const hold = new Promise((r) => { release = r; });
  const { s, view, opened, starts, memo, build } = make({ hold });
  build();
  await settle();
  assert.strictEqual(view.webview.html.includes(sidebarMod.EMPTY), false, 'no home page while the conversation is made');
  assert.match(view.webview.html, /<html lang="en" data-place="sidebar">[\s\S]*<div id="atSplash" role="status" aria-live="polite" data-engine="claude">/, "Claude Code's opening block meanwhile, on the side bar's background");
  assert.match(view.webview.html, /<div class="at-splash-name">Claude Code<\/div><div class="at-splash-state">Opening…<\/div>/, 'a new conversation: the agent alone');
  assert.strictEqual(s.current(), '');
  release();
  await until(() => opened.length);
  assert.deepStrictEqual(starts, [null], 'start() is asked once, with nothing kept yet');
  assert.strictEqual(opened[0].uri.path, '/ses_n1', 'its page goes into the view');
  const p = opened[0].panel;
  assert.strictEqual(p.waitsToStart(), true, 'its program waits for the user');
  assert.deepStrictEqual([s.current(), s.standbyOne(), s.isSidebar(p)], ['ses_n1', 'ses_n1', true]);
  assert.strictEqual(shows(), false, 'no Close button for it');
  assert.strictEqual(s.close(), false, 'nor does Close take it out');
  assert.strictEqual(memo.m.has(sidebarMod.KEY), false, 'not kept as the conversation shown');
  assert.deepStrictEqual(memo.m.get(sidebarMod.STANDBY_KEY).id, 'ses_n1', 'kept as the empty view\'s');
});

test('its first message makes it the conversation shown, with Close, and the next empty view gets a new one', async () => {
  const { s, view, opened, starts, memo, build } = make();
  build();
  await until(() => opened.length);
  const p = opened[0].panel;
  view.fromPage({ type: 'draftKept', text: 'not yet' });
  assert.strictEqual(s.standbyOne(), 'ses_n1', 'typing alone does not make it the conversation shown');
  view.fromPage({ type: 'send', text: 'hello' });
  assert.deepStrictEqual([s.current(), s.standbyOne(), p.waitsToStart()], ['ses_n1', '', false]);
  assert.strictEqual(shows(), true, 'Close shows');
  assert.strictEqual(memo.m.get(sidebarMod.KEY), 'ses_n1', 'kept as the conversation shown');
  assert.strictEqual(memo.m.has(sidebarMod.STANDBY_KEY), false, 'and no longer as the empty view\'s');
  assert.strictEqual(s.close(), true);
  await until(() => opened.length === 2);
  assert.deepStrictEqual(starts, [null, null], 'nothing kept to give back');
  assert.strictEqual(opened[1].uri.path, '/ses_n2');
  assert.strictEqual(s.standbyOne(), 'ses_n2');
});

test('a message of the page shown before, still on the screen as its page loads, does not make it the conversation shown', async () => {
  const { s, view, opened, build } = make();
  build();
  await until(() => opened.length);
  const p = opened[0].panel;
  /* As its ChatPanel says which messages are its page's (src/ui/chat-panel.js ownsMessage). */
  p.ownsMessage = (m) => !m.pageId || m.pageId === 'mine';
  view.fromPage({ type: 'send', text: 'sent on the page before', pageId: 'before' });
  assert.deepStrictEqual([s.standbyOne(), p.waitsToStart()], ['ses_n1', true], 'still the empty view\'s, its program waiting');
  view.fromPage({ type: 'send', text: 'hello', pageId: 'mine' });
  assert.deepStrictEqual([s.current(), s.standbyOne(), p.waitsToStart()], ['ses_n1', '', false]);
});

test('kept while it has had no message: shown again after another conversation, after the view comes back and after a reload', async () => {
  const memo = memento();
  const { s, view, opened, starts, build } = make({ memo });
  build();
  await until(() => opened.length);
  /* Another conversation takes the view, and closes. */
  await s.open('ses_other');
  await settle();
  assert.strictEqual(opened[0].panel.disposed, true);
  assert.deepStrictEqual([s.current(), s.standbyOne(), memo.m.get(sidebarMod.KEY)], ['ses_other', '', 'ses_other']);
  assert.strictEqual(shows(), true);
  s.close();
  await until(() => opened.length === 3);
  assert.strictEqual(opened[2].uri.path, '/ses_n1', 'the same one again');
  assert.strictEqual(starts[1].id, 'ses_n1', 'start() is given the one kept');
  /* The view goes, and comes back. */
  view.dispose();
  assert.strictEqual(memo.m.has(sidebarMod.KEY), false, 'the empty view\'s is not kept as the conversation shown');
  const again = control.view();
  s.provider.resolveWebviewView(again);
  await until(() => opened.length === 4);
  assert.strictEqual(opened[3].uri.path, '/ses_n1');
  assert.strictEqual(opened[3].panel.waitsToStart(), true);
  /* A reload: a sidebar made anew from the same workspace state. */
  const next = make({ memo });
  next.build();
  await until(() => next.opened.length);
  assert.strictEqual(next.opened[0].uri.path, '/ses_n1');
  assert.strictEqual(next.starts[0].id, 'ses_n1');
  assert.strictEqual(next.s.standbyOne(), 'ses_n1');
});

test('New Conversation starting another agent, model or folder draws the empty view again; one with no page wanted shows the home page', async () => {
  const { s, view, opened, starts, build, choice } = make();
  build();
  await until(() => opened.length);
  /* The same choices: nothing changes. */
  control.setConfig('agentTower.chat.claudeNewConversationModel', '');
  await settle();
  assert.deepStrictEqual([opened.length, starts.length], [1, 1]);
  /* Another model, or another effort, of new Claude Code conversations. */
  choice.key = 'claude opus';
  control.setConfig('agentTower.chat.claudeNewConversationModel', 'opus');
  await until(() => opened.length === 2);
  assert.strictEqual(opened[0].panel.disposed, true, 'the earlier one gives way');
  assert.strictEqual(opened[1].uri.path, '/ses_n2');
  /* Another agent, whose empty view is the home page. */
  choice.key = '';
  control.setConfig('agentTower.chat.engine', 'codex');
  await until(() => view.webview.html.includes(sidebarMod.EMPTY));
  assert.strictEqual(opened[1].panel.disposed, true);
  assert.deepStrictEqual([s.current(), s.standbyOne()], ['', '']);
  assert.ok(view.webview.html.includes(sidebarMod.PLACEHOLDER), 'the home page, with its message box');
  /* Back to Claude Code with the model of before: the one made for it is shown again. */
  choice.key = 'claude opus';
  s.newEngineChanged();
  await until(() => opened.length === 3);
  assert.strictEqual(opened[2].uri.path, '/ses_n2');
  /* Another effort of new Claude Code conversations. */
  choice.key = 'claude opus high';
  control.setConfig('agentTower.chat.claudeNewConversationEffort', 'high');
  await until(() => opened.length === 4);
  assert.strictEqual(opened[2].panel.disposed, true, 'an effort set for new conversations makes it again too');
  /* A model of another agent's new conversations is no choice of this one's. */
  control.setConfig('agentTower.chat.codexNewConversationModel', 'gpt-test');
  await settle();
  assert.strictEqual(opened.length, 4);
  delete control.state.config['agentTower.chat.claudeNewConversationModel'];
  delete control.state.config['agentTower.chat.claudeNewConversationEffort'];
  delete control.state.config['agentTower.chat.codexNewConversationModel'];
  delete control.state.config['agentTower.chat.engine'];
});

test('changing the permission mode new Claude Code conversations start in draws the empty view again', async () => {
  const { opened, starts, build, choice } = make();
  build();
  await until(() => opened.length);
  choice.key = 'claude plan';
  control.setConfig('agentTower.chat.claude.initialPermissionMode', 'plan');
  await until(() => opened.length === 2);
  assert.deepStrictEqual([opened[0].panel.disposed, opened[1] && opened[1].uri.path, starts.length], [true, '/ses_n2', 2],
    'the conversation made for the earlier mode closes and another is started for the new one');
  delete control.state.config['agentTower.chat.claude.initialPermissionMode'];
});

test("newStandbyOne names the empty view's conversation, for the view's +, only while it is the one for the current agent and choices and has had no message", async () => {
  let release = null;
  const hold = new Promise((r) => { release = r; });
  const { s, view, opened, build, choice } = make({ hold });
  assert.strictEqual(s.newStandbyOne(), '', 'no view yet');
  build();
  assert.strictEqual(s.newStandbyOne(), '', 'none while it is being made');
  release();
  await until(() => opened.length);
  assert.deepStrictEqual([s.newStandbyOne(), s.newStandbyOne('claude'), s.newStandbyOne('codex')], ['ses_n1', 'ses_n1', ''],
    'the one shown, only for the agent New Conversation starts');
  choice.key = 'claude opus';
  assert.strictEqual(s.newStandbyOne(), '', 'none while New Conversation would make one with other choices');
  choice.key = 'claude';
  view.fromPage({ type: 'send', text: 'hello' });
  assert.deepStrictEqual([s.current(), s.newStandbyOne()], ['ses_n1', ''], 'none once it has had a message');
  await s.open('ses_other');
  assert.strictEqual(s.newStandbyOne(), '', 'nor while another conversation is shown');
});

test('no conversation comes: the home page; and a sidebar without `standby` draws the home page at once', async () => {
  /* start() finds another agent once it has looked for the programs. */
  const { s, view, build, choice } = make();
  build();
  choice.key = '';
  await until(() => view.webview.html.includes(sidebarMod.EMPTY));
  assert.deepStrictEqual([s.current(), s.standbyOne()], ['', '']);

  const plain = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo: memento(), log: () => {} });
  const v = control.view();
  plain.provider.resolveWebviewView(v);
  assert.ok(v.webview.html.includes(sidebarMod.EMPTY), 'without it the home page, drawn at once');
});

test('through extension.js: New Conversation set to start Claude Code fills the empty sidebar with a new conversation, no tab, no status bar note; another agent leaves the home page', async () => {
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
  try {
    const api = extension.activate(context);
    await api.test.registered;
    const viewId = api.test.sidebar().viewId;
    const view = control.view();
    const opened = [];
    control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
    const progress = control.state.progress.length;
    control.state.views[viewId].provider.resolveWebviewView(view);
    const id = await until(() => api.test.sidebar().standby);
    assert.ok(id, 'a new conversation in the empty sidebar');
    assert.strictEqual(api.test.sidebar().current, id);
    assert.deepStrictEqual(opened, [], 'no tab opened');
    assert.strictEqual(control.state.progress.length, progress, 'nothing said in the status bar');
    assert.strictEqual(control.state.context[sidebarMod.SHOWS], false, 'no Close button');
    assert.strictEqual(await control.state.handlers['agentTower.chat.closeSidebarConversation'](), false, 'nothing for Close to take out');
    assert.ok(await until(() => api.test.snapshot(id)), 'the conversation is open in the view');

    /* After a change to the permission mode new Claude Code conversations start in, the sidebar shows a newly made
       conversation in place of the earlier one. */
    control.setConfig('agentTower.chat.claude.initialPermissionMode', 'plan');
    const again = await until(() => { const now = api.test.sidebar().standby; return now && now !== id ? now : null; });
    assert.ok(again, 'after the permission mode changes, the empty sidebar shows another new conversation');
    assert.strictEqual(api.test.sidebar().current, again);

    /* Another agent for new conversations: the home page. */
    control.setConfig('agentTower.chat.engine', 'opencode');
    await until(() => view.webview.html.includes(sidebarMod.EMPTY));
    assert.deepStrictEqual([api.test.sidebar().current, api.test.sidebar().standby], ['', '']);
  } finally {
    delete control.state.config['agentTower.chat.engine'];
    delete control.state.config['agentTower.chat.claude.initialPermissionMode'];
    await extension.deactivate();
  }
});
