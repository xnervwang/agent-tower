// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's home page follows the IDE context switch turned on another chat page at once, as Codex's does
 * (src/host/codex-cmds.js, src/host/chat-sidebar.js tellHomePage, media/codex-home.js homeIdeState): the switch every
 * chat page shares changes, and the home page, while it is Codex's and the view shows it, is told.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const sidebarMod = require('../../src/host/chat-sidebar');
const cmds = require('../../src/host/codex-cmds');

const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
const MODES = [{ value: 'ask', name: 'Ask for approval', description: 'Always ask' }];

function sidebar(info) {
  const posts = [];
  const vscode = { version: '1.110.0', EventEmitter: Emitter, commands: { executeCommand: async () => {} }, workspace: { workspaceFolders: [], onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; }, onDidReceiveMessage: () => ({ dispose() {} }) },
    onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null, start: () => {},
    home: async () => info, history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  return { s, posts };
}

test('the sidebar tells Codex\'s home page while the view shows it, and no other page', async () => {
  const codex = sidebar({ modes: MODES, mode: 'ask', title: 'q', learn: '', ide: true });
  await settle();
  assert.equal(codex.s.tellHomePage({ type: 'homeIdeState', on: false }), true);
  await settle();
  assert.deepEqual(codex.posts[codex.posts.length - 1], { type: 'homeIdeState', on: false });
  codex.s.dispose();
  const other = sidebar(null);
  await settle();
  assert.equal(other.s.tellHomePage({ type: 'homeIdeState', on: false }), false, 'another agent\'s home page has no switch');
  assert.ok(!other.posts.some((m) => m.type === 'homeIdeState'));
  other.s.dispose();
});

test('IDE context turned on any chat page goes to the home page at once', () => {
  const told = [];
  const changed = new Emitter();
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: (m) => { told.push(m); return true; } },
    newConversationId: async () => '', manager: { has: () => false, onDidChange: () => ({ dispose() {} }) },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    ideContext: { on: () => true, set: async () => {}, text: () => '', onDidChange: changed.event },
  });
  changed.fire(false);
  changed.fire(true);
  assert.deepEqual(told, [{ type: 'homeIdeState', on: false }, { type: 'homeIdeState', on: true }]);
  c.dispose();
  changed.fire(false);
  assert.equal(told.length, 2, 'not after the commands are disposed');
});

test('the home page takes the state it is told', () => {
  const own = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'codex-home.js'), 'utf8');
  assert.match(own, /if \(m\.type === 'homeIdeState' && H\.codex && typeof m\.on === 'boolean'\) \{ H\.ide = m\.on; paint\(\); return true; \}/);
});
