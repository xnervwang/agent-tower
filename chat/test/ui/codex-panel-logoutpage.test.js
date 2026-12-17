// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * After Log Out of Codex, Codex's page goes to its sign-in page: the sidebar's empty view follows Codex's account
 * (src/host/codex-cmds.js followAccount) and, once Codex wants a sign-in where it did not, is drawn again
 * (src/host/chat-sidebar.js signInWanted), a new Codex conversation's page that had no first message let go of, so that
 * the home page shows Codex's sign-in page; signed in again, the view shows a new conversation's page again.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
const drained = () => new Promise((r) => setImmediate(r));
const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await drained(); return fn(); };

/* ---- the host's side (src/host/codex-cmds.js) ---- */

const cmds = require('../../src/host/codex-cmds');
/* A Codex engine whose sign-in is wanted while `state.needed`, telling account changes through `account`. */
function engineFor(state) {
  const account = new Emitter();
  return {
    account,
    newConversationMode: async () => ({ mode: 'ask', modes: [{ value: 'ask', name: 'Ask for approval', description: '' }] }),
    signInState: async () => ({ needed: state.needed, channel: 'Codex' }),
    signInStart: async () => ({ loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' }),
    onDidChangeSignIn: new Emitter().event,
    onDidChangeAccountInfo: account.event,
  };
}
function hostWith(engine, { agent = 'codex' } = {}) {
  const wanted = [];
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }), parse: (s) => s },
    env: { openExternal: async () => true, clipboard: { writeText: async () => {} } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const memo = new Map();
  const manager = new Emitter();
  const c = cmds.createCodexCmds({
    vscode, log: () => {},
    sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: () => true, refreshHome: () => {}, signInWanted: () => { wanted.push(1); } },
    newConversationId: async () => 'cx-1', manager: { has: () => false, onDidChange: manager.event },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    newEngine: () => agent, codexEngine: () => engine, conversationOf: () => null,
    memo: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  });
  return { c, wanted, manager };
}

test('once Codex wants a sign-in where it did not, as after Log out, the sidebar\'s empty view is drawn again, once', async () => {
  const state = { needed: false };
  const e = engineFor(state);
  const h = hostWith(e);
  /* A conversation opened: Codex's engine is there, and its account is followed. */
  h.manager.fire();
  assert.equal(e.account.fns.size, 1, 'the account is followed');
  e.account.fire();
  await drained();
  assert.deepEqual(h.wanted, [], 'signed in: nothing drawn again');
  state.needed = true;
  e.account.fire();
  await until(() => h.wanted.length);
  assert.deepEqual(h.wanted, [1], 'logged out: the empty view is drawn again');
  e.account.fire();
  await drained();
  assert.deepEqual(h.wanted, [1], 'still wanting one: not again');
  state.needed = false;
  e.account.fire();
  await drained();
  state.needed = true;
  e.account.fire();
  await until(() => h.wanted.length > 1);
  assert.deepEqual(h.wanted, [1, 1], 'signed in and logged out again: drawn again');
  h.c.dispose();
  assert.equal(e.account.fns.size, 0, 'no longer followed once disposed');
});

test('the home page drawn while Codex already wants a sign-in is not drawn again for it; another agent\'s empty view is left as it is', async () => {
  const state = { needed: true };
  const e = engineFor(state);
  const h = hostWith(e);
  const info = await h.c.home();
  assert.equal(info.signIn, true, 'the home page is the sign-in page');
  assert.equal(e.account.fns.size, 1, 'the account is followed from the home page');
  e.account.fire();
  await drained();
  assert.deepEqual(h.wanted, [], 'the sign-in page shows already');
  h.c.dispose();

  const other = { needed: false };
  const e2 = engineFor(other);
  const h2 = hostWith(e2, { agent: 'claude' });
  h2.manager.fire();
  other.needed = true;
  e2.account.fire();
  await drained();
  await drained();
  assert.deepEqual(h2.wanted, [], 'New Conversation starts Claude Code: its empty view is not Codex\'s');
  h2.c.dispose();
});

/* ---- the sidebar's side (src/host/chat-sidebar.js) ---- */

test('the sidebar lets go of a new Codex conversation\'s page with no first message and shows the home page; signed in again, a new one\'s page', async () => {
  const fake = require('../host/fake-vscode');
  const { vscode, control } = fake.create();
  fake.install(vscode);
  const sidebarMod = require('../../src/host/chat-sidebar');
  const memo = new Map();
  const opened = [];
  let made = 0;
  const signIn = { needed: false };
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ uri: doc.uri, panel }); } };
  /* As the window's codexStandby: no conversation while Codex wants a sign-in, for the home page. */
  const standby = { key: () => 'codex', start: async () => (signIn.needed ? null : { id: `cx_n${++made}`, key: 'codex', at: Date.now(), startsAnew: true }) };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } }, start: () => {}, standby, log: () => {} });
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { view.show(); };
  s.provider.resolveWebviewView(view);
  await until(() => opened.length);
  const p = opened[0].panel;
  assert.equal(s.standbyOne(), 'cx_n1', 'a new Codex conversation\'s page, waiting for its first message');
  signIn.needed = true;
  s.signInWanted();
  await until(() => view.webview.html.includes(sidebarMod.EMPTY));
  assert.deepEqual([p.disposed, s.standbyOne(), s.current(), view.webview.html.includes(sidebarMod.EMPTY)], [true, '', '', true],
    'let go of, and the home page (Codex\'s sign-in page while one is wanted) in the view');
  signIn.needed = false;
  s.refreshHome();
  await until(() => opened.length > 1);
  assert.deepEqual([opened.length, opened[1].uri.path, s.standbyOne()], [2, '/cx_n2', 'cx_n2'], 'signed in: a new conversation\'s page again');
  /* A conversation the view shows with its messages stays. */
  assert.equal(await s.open('cx_real'), true);
  await drained();
  signIn.needed = true;
  s.signInWanted();
  await drained();
  assert.equal(s.current(), 'cx_real', 'a conversation with messages is not let go of');
});
