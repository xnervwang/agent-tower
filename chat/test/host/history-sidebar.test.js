// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's part in the history list (src/host/chat-sidebar.js): its page without a conversation loads the list,
 * and whenBuilt() waits for VS Code to build the view, which it does after the command that shows it has returned.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const sidebarMod = require('../../src/host/chat-sidebar');

const memento = (m = new Map()) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });

function make(history) {
  const editor = { resolveCustomEditor: async () => {} };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo: memento(), history, log: () => {} });
  return { s, view: control.view() };
}

test('whenBuilt() gives the view\'s webview once VS Code builds the view, and null when it does not in time', async () => {
  const { s, view } = make(null);
  assert.strictEqual(s.webview(), null, 'not built yet');
  const waiting = s.whenBuilt(2000);
  setTimeout(() => s.provider.resolveWebviewView(view), 30);
  assert.strictEqual(await waiting, view.webview);
  assert.strictEqual(await s.whenBuilt(10), view.webview, 'at once when it is built');
  const other = make(null);
  assert.strictEqual(await other.s.whenBuilt(30), null);
});

test('the page without a conversation loads the history list from its parts and gives the list its webview', () => {
  const attached = [];
  const parts = { roots: [vscode.Uri.file('/ext/chat/media'), vscode.Uri.file('/ext/src/page')], csp: 'webview:',
    head: '<link rel="stylesheet" href="row.css">', tail: '<script src="history-list.js"></script>' };
  const { s, view } = make({ parts: () => parts, attach: (w) => { attached.push(w); return { dispose() { attached.push('gone'); } }; } });
  s.provider.resolveWebviewView(view);
  const html = view.webview.html;
  assert.ok(html.includes(sidebarMod.EMPTY));
  assert.match(html, /style-src webview: 'unsafe-inline'; script-src webview: 'nonce-[^']+'; img-src webview: data:;/, 'its files may load, with the logos as data: URIs');
  assert.ok(html.indexOf('window.ChatVsCodeApi = () => vscode;') < html.indexOf('<script src="history-list.js">'), 'the list shares the page\'s VS Code API');
  assert.ok(html.includes('<link rel="stylesheet" href="row.css"></head>'));
  assert.deepStrictEqual(view.webview.options.localResourceRoots.map((u) => u.path), ['/ext/chat/media', '/ext/src/page']);
  assert.deepStrictEqual(attached, [view.webview]);
  const again = control.view();
  s.provider.resolveWebviewView(again);
  assert.deepStrictEqual(attached, [view.webview, 'gone', again.webview], 'the view built again lets go of the old page\'s list and gives the new one its own');
});

test('without the history list the page is the plain one', () => {
  const { s, view } = make(null);
  s.provider.resolveWebviewView(view);
  assert.match(view.webview.html, /default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-[^']+'; img-src data:;">/, 'its pictures\' thumbnails as data: addresses');
  assert.strictEqual(view.webview.options.localResourceRoots, undefined);
});
