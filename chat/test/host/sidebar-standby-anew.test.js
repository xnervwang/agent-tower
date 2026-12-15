// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's empty view as the page of a conversation whose first message starts another one in its place
 * (src/host/chat-sidebar.js standby, start() answering `startsAnew`), as a Codex one is: its first message does not make
 * it the conversation shown, so that the one started for the message takes the view and the one that waited is not
 * kept as shown; and the view's home page, drawn again once Codex is signed in on it, gives way to such a page when New
 * Conversation's agent has one.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const sidebarMod = require('../../src/host/chat-sidebar');

const memento = (m = new Map()) => ({ m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });
/* Every microtask and timer the sidebar queued has run. */
const drained = () => new Promise((r) => setImmediate(r));
const until = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await drained(); return fn(); };

/* A sidebar with a stand-in chat editor and a standby whose key() is `choice.key` and whose start() makes cx_n1,
   cx_n2, ..., each one whose first message starts another. */
function make({ choice = { key: 'codex' } } = {}) {
  const opened = [];
  const starts = [];
  let made = 0;
  const memo = memento();
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ uri: doc.uri, panel }); } };
  const standby = {
    key: () => choice.key,
    start: async (kept) => {
      starts.push(kept);
      if (!choice.key) return null;
      return { id: `cx_n${++made}`, key: choice.key, at: Date.now(), startsAnew: true };
    },
  };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo, start: () => {}, standby, log: () => {} });
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { view.show(); };
  s.provider.resolveWebviewView(view);
  return { s, view, opened, starts, memo, choice };
}
const shows = () => control.state.context[sidebarMod.SHOWS];

test('the first message of a page whose conversation starts another does not make it the conversation shown; the one started takes the view', async () => {
  const { s, view, opened, memo } = make();
  await until(() => opened.length);
  const p = opened[0].panel;
  assert.deepStrictEqual([opened[0].uri.path, s.standbyOne(), p.waitsToStart()], ['/cx_n1', 'cx_n1', true], 'its page is in the view, waiting');
  view.fromPage({ type: 'send', text: 'hello' });
  await drained();
  assert.deepStrictEqual([s.current(), s.standbyOne(), memo.m.has(sidebarMod.KEY), shows()], ['cx_n1', 'cx_n1', false, false],
    'still the empty view\'s, not kept as the conversation shown, and no Close');
  /* The conversation started for the message is opened in the view. */
  assert.strictEqual(await s.open('cx_real'), true);
  await drained();
  assert.deepStrictEqual([p.disposed, s.current(), s.standbyOne(), memo.m.get(sidebarMod.KEY), shows()], [true, 'cx_real', '', 'cx_real', true],
    'the one that waited gives way to it, which is the conversation shown');
});

test('the home page drawn again (after a sign-in on it) gives way to a new conversation\'s page when one is wanted now', async () => {
  const choice = { key: '' };
  const { s, view, opened, starts } = make({ choice });
  await until(() => view.webview.html.includes(sidebarMod.EMPTY));
  assert.deepStrictEqual([opened.length, starts.length], [0, 0], 'none wanted: the home page, with nothing made');
  choice.key = 'codex';
  s.refreshHome();
  await until(() => opened.length);
  assert.deepStrictEqual([opened.length, opened[0] && opened[0].uri.path, s.standbyOne()], [1, '/cx_n1', 'cx_n1']);
});
