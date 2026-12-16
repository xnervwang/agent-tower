// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar (src/host/chat-sidebar.js) holding a conversation that waits for its first message, opened in it as
 * Open Codex Sidebar opens one while New Conversation starts another agent, not made for its empty view: the
 * conversation started for that message takes over its page in place (inPlaceOf()), as it does the empty view's, and
 * what the empty view keeps for its own page stays as it was.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('../host/fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const sidebarMod = require('../../src/host/chat-sidebar');

const memento = (m = new Map()) => ({ m, get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { if (v === undefined) m.delete(k); else m.set(k, v); } });
const drained = () => new Promise((r) => setImmediate(r));

test('the conversation started for the first message of a waiting one opened in the sidebar takes over its page', async () => {
  const opened = [];
  const kept = { id: 'cl_n1', key: 'claude-of-before', at: Date.now() };
  const memo = memento(new Map([[sidebarMod.STANDBY_KEY, kept]]));
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ id: doc.uri.path.slice(1), panel }); } };
  /* New Conversation starts OpenCode: the empty view is the home page. */
  const standby = { key: () => '', start: async () => null };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo, start: () => {}, standby, log: () => {} });
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { view.show(); };
  s.provider.resolveWebviewView(view);
  await drained();
  assert.strictEqual(await s.open('cx_wait'), true);
  await drained();
  const waiting = opened.find((o) => o.id === 'cx_wait');
  assert.ok(waiting, 'its page is in the view');
  /* Its first message: the host starts a conversation in its place and opens it in the view. */
  s.inPlaceOf('cx_wait', { text: 'hello' });
  assert.strictEqual(await s.open('cx_real'), true);
  await drained();
  const real = opened.find((o) => o.id === 'cx_real');
  assert.ok(real, 'the one started is opened in the view');
  assert.deepStrictEqual([real.panel.adoptsPage, waiting.panel.disposed, s.current()], [{ text: 'hello' }, true, 'cx_real'],
    'it takes over the page as it is, the one that waited let go');
  assert.deepStrictEqual(memo.m.get(sidebarMod.STANDBY_KEY), kept, 'the empty view\'s own page is kept as it was');
});
