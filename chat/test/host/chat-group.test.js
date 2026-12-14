// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chatColumn, placeChat, lockChatGroup } = require('../../src/host/chat-group');

const chat = { kind: 'chat' };
const file = { kind: 'file' };
const isChat = (t) => t.kind === 'chat';
const windowWith = (...groups) => {
  const all = groups.map(([viewColumn, tabs, isActive]) => ({ viewColumn, tabs, isActive: !!isActive }));
  return { ViewColumn: { One: 1, Beside: -2 }, window: { tabGroups: { all, activeTabGroup: all.find((g) => g.isActive) || all[0] } } };
};

test('with no chat tab open, a conversation opens in the first group, not in the active split to the right', () => {
  assert.equal(chatColumn(windowWith([1, [file]], [2, [file], true]), isChat), 1);
  assert.equal(chatColumn(windowWith([1, []], [2, [], true]), isChat), 1);
});

test('a group holding only chat tabs comes first, the active one if there are several', () => {
  assert.equal(chatColumn(windowWith([1, [file, chat]], [2, [chat]], [3, [file], true]), isChat), 2);
  assert.equal(chatColumn(windowWith([1, [chat]], [2, [chat], true]), isChat), 2);
});

test('then a group with a chat tab among other tabs', () => {
  assert.equal(chatColumn(windowWith([1, [file]], [2, [file, chat]], [3, [file], true]), isChat), 2);
  assert.equal(chatColumn(windowWith([1, [file, chat]], [2, [chat, file], true]), isChat), 2);
});

test('with no groups listed, the first column', () => {
  assert.equal(chatColumn(windowWith(), isChat), 1);
});

test('lockEditorGroups off: placeChat goes where chatColumn does and locks nothing, a pick from a list too', () => {
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [file], true]), isChat, { lock: false }), { viewColumn: 1, lock: false });
  assert.deepEqual(placeChat(windowWith([1, [file, chat]], [2, [file], true]), isChat, { lock: false, fromList: true }), { viewColumn: 1, lock: false });
});

test('lockEditorGroups on: a group of chat tabs alone, else an empty group, else a new group beside, and the group is locked', () => {
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [chat]]), isChat, { lock: true }), { viewColumn: 2, lock: true }, 'a group of chats takes it');
  assert.deepEqual(placeChat(windowWith([1, [], true]), isChat, { lock: true }), { viewColumn: 1, lock: true }, 'an empty window: its group, locked');
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [], true]), isChat, { lock: true }), { viewColumn: 2, lock: true });
  assert.deepEqual(placeChat(windowWith([1, [file, chat], true]), isChat, { lock: true }), { viewColumn: -2, lock: true }, 'a chat among files does not count: a new group beside');
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [file], true]), isChat, { lock: true }), { viewColumn: -2, lock: true });
});

test('openSessionsInActiveGroup: a conversation picked in a list goes into the active group, unlocked; a new one does not', () => {
  const w = windowWith([1, [chat]], [2, [file], true]);
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: true, inActiveGroup: true }), { viewColumn: 2, lock: false });
  assert.deepEqual(placeChat(w, isChat, { lock: false, fromList: true, inActiveGroup: true }), { viewColumn: 2, lock: false });
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: false, inActiveGroup: true }), { viewColumn: 1, lock: true });
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: true, inActiveGroup: false }), { viewColumn: 1, lock: true });
});

/* A window whose tabs can change after the fact, firing onDidChangeTabs, and which records the commands run. */
function liveWindow(...groups) {
  const w = windowWith(...groups);
  const listeners = new Set();
  w.window.tabGroups.onDidChangeTabs = (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; };
  Object.defineProperty(w.window.tabGroups, 'activeTabGroup', { get: () => w.window.tabGroups.all.find((g) => g.isActive) || w.window.tabGroups.all[0] });
  w.ran = [];
  w.commands = { executeCommand: async (c) => { w.ran.push(c); } };
  w.change = (fn) => { fn(w.window.tabGroups.all); for (const l of [...listeners]) l({}); };
  w.listening = () => listeners.size;
  return w;
}
const mine = { kind: 'chat', mine: true };
const isMine = (t) => t.mine === true;
const LOCK = 'workbench.action.lockEditorGroup';

test('lockChatGroup locks the active group when it already shows the new tab among chat tabs alone', async () => {
  const w = liveWindow([1, [file]], [2, [chat, mine], true]);
  assert.equal(await lockChatGroup(w, isChat, isMine, { ms: 1000 }), true);
  assert.deepEqual(w.ran, [LOCK]);
});

test('lockChatGroup waits for the window\'s tabs to show the new tab in the active group, then locks it', async () => {
  const w = liveWindow([1, [file]], [2, [file], true]);
  const locking = lockChatGroup(w, isChat, isMine, { ms: 3000 });
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(w.ran, [], 'nothing is locked while the active group is still the one with the file');
  w.change((all) => { for (const g of all) g.isActive = false; all.push({ viewColumn: 3, tabs: [mine], isActive: true }); });
  assert.equal(await locking, true);
  assert.deepEqual(w.ran, [LOCK]);
  assert.equal(w.listening(), 0, 'and it stops listening');
});

test('lockChatGroup leaves a group holding other tabs unlocked, and gives up when the tab does not show', async () => {
  const w = liveWindow([1, [file, mine], true]);
  assert.equal(await lockChatGroup(w, isChat, isMine, { ms: 1000 }), false);
  const never = liveWindow([1, [file], true]);
  assert.equal(await lockChatGroup(never, isChat, isMine, { ms: 200 }), false);
  assert.deepEqual([w.ran, never.ran, never.listening()], [[], [], 0]);
});
