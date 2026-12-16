// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the chat sidebar is the chat page in front of the chat tabs (src/host/chat-sidebar.js aheadOne()), which the
 * sources' isFocused() follow, so that Next and Previous Conversation step from the sidebar's conversation once the
 * sidebar was brought forward, as the Claude Code panel steps from the chat page focused last: showing a conversation
 * puts the view in front, a chat tab coming forward puts it behind, a page taking the focus puts its own in front, the
 * empty view keeps it there with its new conversation's page or none, and a hidden view is never in front.
 */
const test = require('node:test');
const assert = require('node:assert');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const sidebarMod = require('../../src/host/chat-sidebar');

const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

function make({ tabs = new Map(), standby = null } = {}) {
  const opened = [];
  const editor = { resolveCustomEditor: async (doc, panel) => { opened.push({ uri: doc.uri, panel }); } };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: (id) => tabs.get(id) || null, start: () => {}, log: () => {}, standby });
  const view = control.view();
  control.state.handlers[`${s.viewId}.focus`] = () => { if (!s.built) { s.built = true; s.provider.resolveWebviewView(view); } view.show(); };
  return { s, view, opened };
}

test('showing a conversation puts the view in front; a chat tab coming forward puts it behind', async () => {
  const { s } = make();
  assert.strictEqual(s.aheadOne(), null, 'before anything is shown the view is not in front');
  let told = 0;
  s.onDidChangeLook(() => told++);
  await s.open('ses_s1');
  await settle();
  assert.strictEqual(s.aheadOne(), 'ses_s1');
  const before = told;
  s.tabInFront();
  assert.strictEqual(s.aheadOne(), null);
  assert.ok(told > before, 'going behind is told, for the sources to report the conversation in front');
  s.tabInFront();
  assert.strictEqual(told, before + 1, 'and told once');
});

test('a page taking the focus puts its own in front: the sidebar\'s page the view, a tab\'s page the tab', async () => {
  const { s, opened } = make();
  await s.open('ses_s2');
  await settle();
  const side = opened[0].panel;
  s.tabInFront();
  s.pageFocused(side);
  assert.strictEqual(s.aheadOne(), 'ses_s2', 'the sidebar\'s chat page took the focus');
  s.pageFocused(control.panel());
  assert.strictEqual(s.aheadOne(), null, 'a tab\'s chat page took it');
});

test('bringing the sidebar\'s panel forward puts the view in front; showing it without the focus does not', async () => {
  const { s, opened } = make();
  await s.open('ses_s3');
  await settle();
  const p = opened[0].panel;
  s.tabInFront();
  p.reveal(p.viewColumn, true);
  assert.strictEqual(s.aheadOne(), null, 'preserveFocus leaves the tab in front');
  p.reveal(p.viewColumn);
  assert.strictEqual(s.aheadOne(), 'ses_s3');
});

test('a conversation in a tab is brought forward there: the view goes behind it', async () => {
  const tab = control.panel();
  const { s } = make({ tabs: new Map([['ses_t1', tab]]) });
  await s.open('ses_s4');
  await settle();
  assert.strictEqual(s.aheadOne(), 'ses_s4');
  await s.open('ses_t1');
  assert.strictEqual(tab.revealed, 1);
  assert.strictEqual(s.aheadOne(), null);
});

test('a hidden view is not in front, and is again once shown', async () => {
  const { s, view } = make();
  await s.open('ses_s5');
  await settle();
  view.setVisible(false);
  assert.strictEqual(s.aheadOne(), null);
  view.setVisible(true);
  assert.strictEqual(s.aheadOne(), 'ses_s5');
});

test('emptied while in front: its new conversation\'s page is in front, or with the home page no conversation is', async () => {
  let n = 0;
  const standby = { key: () => 'claude', start: async () => ({ id: `ses_new${++n}`, key: 'claude', at: Date.now() }) };
  const a = make({ standby });
  await a.s.open('ses_s6');
  await settle();
  assert.strictEqual(a.s.close(), true);
  await settle();
  assert.strictEqual(a.s.standbyOne(), 'ses_new1');
  assert.strictEqual(a.s.aheadOne(), 'ses_new1', 'the empty view\'s new conversation is the one in front');

  const b = make();
  await b.s.open('ses_s7');
  await settle();
  b.s.close();
  await settle();
  assert.strictEqual(b.s.aheadOne(), '', 'the home page holds no conversation, and the view is still in front');
  b.s.tabInFront();
  b.view.fromPage({ type: 'pageFocused' });
  assert.strictEqual(b.s.aheadOne(), '', 'the home page taking the focus puts the view in front again');
});
