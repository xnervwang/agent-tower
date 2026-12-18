// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the slash commands kept for a conversation whose program has not listed them yet (src/host/known-commands.js
 * and src/ui/chat-panel.js commandsPlace): as Claude Code's panel keeps them, for the folder and the channel the program
 * ran with, in the workspace's state, for sixty days; the lists once kept in the global state for every folder go.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const K = require('../../src/host/known-commands');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const DAY = 24 * 60 * 60 * 1000;

/* A vscode.Memento kept in memory. */
function memento(start = {}) {
  const kept = { ...start };
  return { kept, get: (k, d) => (Object.prototype.hasOwnProperty.call(kept, k) ? kept[k] : d), update: (k, v) => { if (v === undefined) delete kept[k]; else kept[k] = v; return Promise.resolve(); } };
}

const here = { folder: '/w/app', channel: 'Work' };
const init = [{ name: 'init', description: 'Initialize a new CLAUDE.md file' }];

test('the commands are kept for the folder and the channel the program ran with, one record for each agent', () => {
  let t = 1000;
  const state = memento();
  const s = K.createCommandsStore({ state, now: () => t });
  s.set('claude', init, here);
  assert.deepEqual(state.kept['chat.knownCommands.claude'], { savedAt: 1000, folder: '/w/app', channel: 'Work', commands: init });
  assert.deepEqual(s.get('claude', here), init, 'the same folder and channel get them');
  assert.deepEqual(s.get('claude', { folder: '/w/other', channel: 'Work' }), [], 'another folder gets none');
  assert.deepEqual(s.get('claude', { folder: '/w/app', channel: 'Home' }), [], 'nor does another channel');
  assert.deepEqual(s.get('opencode', here), [], 'nor another agent');
  s.set('claude', [{ name: 'review', description: '' }], { folder: '/w/other', channel: 'Work' });
  assert.deepEqual(s.get('claude', here), [], 'the record of the folder the program ran in last stands in place of the one before');
  t += 1;
  assert.deepEqual(s.get('claude', { folder: '/w/other', channel: 'Work' }).map((c) => c.name), ['review']);
});

test('a record holds for sixty days, and a list kept for every folder at once is not read', () => {
  let t = 0;
  const state = memento({ 'chat.knownCommands.opencode': [{ name: 'old', description: '' }] });
  const s = K.createCommandsStore({ state, now: () => t });
  assert.deepEqual(s.get('opencode', here), [], 'a bare list has no folder');
  s.set('claude', init, here);
  t = 60 * DAY;
  assert.deepEqual(s.get('claude', here), init, 'sixty days on');
  t = 60 * DAY + 1;
  assert.deepEqual(s.get('claude', here), [], 'and not after');
  t = -1;
  assert.deepEqual(s.get('claude', here), [], 'nor before it was kept, a clock put back');
  assert.equal(K.KEEP_MS, 60 * DAY);
});

test('the lists once kept in the global state for every folder go when the window starts', () => {
  const g = memento({ 'chat.knownCommands.claude': init, 'chat.knownCommands.codex': [], 'chat.other': 1 });
  K.forgetGlobalLists(g);
  assert.deepEqual(Object.keys(g.kept), ['chat.other']);
  const src = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(src, /knownCommands\.createCommandsStore\(\{ state: context\.workspaceState \}\)/, 'the store is the workspace\'s');
  assert.match(src, /if \(memo\) knownCommands\.forgetGlobalLists\(memo\);/);
  assert.match(src, /\n {6}commandsStore,\n/, 'and every chat page gets it');
});

/* A ChatPanel of a Claude Code conversation in `cwd` on `channel`, one of two it may run on, whose program has not listed
   its commands. */
function panelOn(store, { cwd = '/w/app', channel = 'Work', engine = 'claude' } = {}) {
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  conversation.cwd = cwd;
  conversation.options = () => [{ id: 'channel', name: 'Channel', value: channel, values: [{ value: 'Work', name: 'Work' }, { value: 'Home', name: 'Home' }] }];
  conversation.commands = () => [];
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, commandsStore: store });
  return { chat, conversation };
}

test('a conversation gets the commands kept for its folder and channel, and keeps those its program lists there', () => {
  const state = memento();
  const s = K.createCommandsStore({ state, now: () => 5 });
  s.set('claude', init, here);
  const same = panelOn(s);
  try { assert.deepEqual(same.chat.commands, init, 'the same folder and channel'); } finally { same.chat.dispose(); }
  for (const other of [{ cwd: '/w/other' }, { channel: 'Home' }]) {
    const p = panelOn(s, other);
    try { assert.deepEqual(p.chat.commands, [], `none in ${JSON.stringify(other)}`); } finally { p.chat.dispose(); }
  }
  const single = createFakeConversation({ turns: [] });
  single.engine = 'claude';
  single.cwd = '/w/app';
  single.commands = () => [];
  s.set('claude', init, { folder: '/w/app', channel: '' });
  const one = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: single, listModels: async () => [], respond() {}, commandsStore: s });
  try { assert.deepEqual(one.commands, init, 'with one channel, by the folder alone'); } finally { one.dispose(); }
  const later = panelOn(s, { cwd: '/w/other', channel: 'Home' });
  try {
    later.conversation.emit({ type: 'commands', commands: [{ name: 'compact', description: 'Compact' }] });
    assert.deepEqual(state.kept['chat.knownCommands.claude'], { savedAt: 5, folder: '/w/other', channel: 'Home', commands: [{ name: 'compact', description: 'Compact' }] });
  } finally { later.chat.dispose(); }
});

test('a Windows folder is the same folder whatever case its drive letter is in and whichever slashes it has', () => {
  const state = memento();
  const s = K.createCommandsStore({ state, now: () => 7 });
  s.set('opencode', init, { folder: 'c:\\w\\app', channel: '' });
  assert.deepEqual(s.get('opencode', { folder: 'C:\\w\\app', channel: '' }), init, 'a conversation opened from the history with C:');
  assert.deepEqual(s.get('opencode', { folder: 'C:/w/app', channel: '' }), init, 'and with forward slashes');
  assert.deepEqual(s.get('opencode', { folder: 'C:\\w\\App', channel: '' }), [], 'the rest of the path is compared as it is');
  assert.deepEqual(s.get('opencode', { folder: 'D:\\w\\app', channel: '' }), [], 'another drive is another folder');
  s.set('claude', init, here);
  assert.deepEqual(s.get('claude', { folder: '/W/app', channel: 'Work' }), [], 'a path without a drive letter is compared as it is');
});
