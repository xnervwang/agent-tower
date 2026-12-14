// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The information and chime buttons of the sidebar's home page while it is Codex's (src/host/codex-cmds.js home() and
 * homeAsk, src/host/chat-sidebar.js): what home() says of them, each left out where its setting turns it off; the chime
 * button mutes and unmutes the chimes every chat page shares; a value of the information box is copied; the chimes
 * muted on another page, or a setting changed, reach the home page at once.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const sidebarMod = require('../../src/host/chat-sidebar');
const cmds = require('../../src/host/codex-cmds');

const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

function make({ settings = {} } = {}) {
  const told = [], copied = [];
  const conf = new Emitter();
  const sound = { now: true, set(on) { this.now = on === true; conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.chime' }); }, on() { return this.now; } };
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }) }, env: { clipboard: { writeText: async (t) => { copied.push(t); } } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => (k in settings ? settings[k] : d) }), onDidChangeConfiguration: conf.event },
  };
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: (m) => { told.push(m); return true; } },
    newConversationId: async () => '', manager: { has: () => false, onDidChange: () => ({ dispose() {} }) },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true, newEngine: () => 'codex',
    codexEngine: () => ({ newConversationMode: async () => ({ mode: 'ask', modes: [{ value: 'ask', name: 'Ask for approval' }] }) }),
    sound,
  });
  return { c, told, copied, conf, sound, settings };
}

test('home() says the information and chime buttons are drawn, and whether the chimes are on', async () => {
  const h = make();
  assert.deepEqual((await h.c.home()).tools, { info: true, sound: { shown: true, on: true } });
  h.c.dispose();
  const off = make({ settings: { infoButton: false, chimeButton: false } });
  assert.deepEqual((await off.c.home()).tools, { info: false, sound: { shown: false, on: true } }, 'each left out where its setting turns it off');
  off.c.dispose();
});

test('the chime button mutes and unmutes the chimes every chat page shares; a value is copied; the home page follows changes', async () => {
  const h = make();
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSound', on: false }), { type: 'homeTools', info: true, sound: { shown: true, on: false } });
  assert.equal(h.sound.now, false);
  assert.deepEqual(h.told.pop(), { type: 'homeTools', info: true, sound: { shown: true, on: false } }, 'and the change, as any page\'s, reaches the home page');
  h.sound.set(true);
  assert.deepEqual(h.told.pop(), { type: 'homeTools', info: true, sound: { shown: true, on: true } }, 'the chimes turned on another chat page');
  h.settings.infoButton = false;
  h.conf.fire({ affectsConfiguration: (k) => k === 'agentTower.chat.infoButton' });
  assert.deepEqual(h.told.pop(), { type: 'homeTools', info: false, sound: { shown: true, on: true } }, 'a setting turning a button off');
  assert.equal(await h.c.homeAsk({ type: 'homeCopy', text: 'no conversation started in this page yet' }), null);
  assert.deepEqual(h.copied, ['no conversation started in this page yet']);
  h.c.dispose();
});

test('the sidebar passes the buttons to Codex\'s home page, and its chime and copy asks to the host', async () => {
  const posts = [], asked = [];
  const heard = new Set();
  const vscode = { version: '1.110.0', EventEmitter: Emitter, commands: { executeCommand: async () => {} }, workspace: { workspaceFolders: [], onDidChangeConfiguration: () => ({ dispose() {} }) } };
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; },
    onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } }, onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const tools = { info: true, sound: { shown: true, on: false } };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null, start: () => {},
    home: async () => ({ modes: [{ value: 'ask', name: 'Ask' }], mode: 'ask', title: 'q', learn: '', tools }),
    ask: async (m) => { asked.push(m); return m.type === 'homeSound' ? { type: 'homeTools', ...tools } : null; },
    history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  await settle();
  assert.deepEqual(posts[0].tools, tools);
  for (const fn of heard) { fn({ type: 'homeSound', on: true }); fn({ type: 'homeCopy', text: 'x' }); }
  await settle();
  assert.deepEqual(asked.map((m) => m.type), ['homeSound', 'homeCopy']);
  assert.deepEqual(posts[posts.length - 1], { type: 'homeTools', ...tools }, 'the host\'s answer goes back to the page');
  s.dispose();
});
