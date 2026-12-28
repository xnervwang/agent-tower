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

test('lockEditorGroups on: a group of chat tabs alone, locked; else one with chat tabs among others, unlocked; else the window\'s only group when it is empty, else a new group beside, locked', () => {
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [chat]]), isChat, { lock: true }), { viewColumn: 2, lock: true }, 'a group of chats takes it');
  assert.deepEqual(placeChat(windowWith([1, [], true]), isChat, { lock: true }), { viewColumn: 1, lock: true }, 'an empty window: its group, locked');
  assert.deepEqual(placeChat(windowWith([1, [file, chat], true]), isChat, { lock: true }), { viewColumn: 1, lock: false }, 'a chat among files: that group, not locked');
  const eight = Array.from({ length: 8 }, () => chat);
  assert.deepEqual(placeChat(windowWith([1, [...eight, file]]), isChat, { lock: true }), { viewColumn: 1, lock: false }, 'eight chat tabs and a file: that group, not a new one beside it');
  assert.deepEqual(placeChat(windowWith([1, [file, chat]], [2, [chat], true]), isChat, { lock: true }), { viewColumn: 2, lock: true }, 'a group of chats alone before a mixed one');
  assert.deepEqual(placeChat(windowWith([1, [file, chat]], [2, [chat, file], true]), isChat, { lock: true }), { viewColumn: 2, lock: false }, 'of two mixed groups, the active one');
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [], true]), isChat, { lock: true }), { viewColumn: -2, lock: true }, 'an empty group beside others: a new group beside, as Claude Code\'s panel does');
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [file], true]), isChat, { lock: true }), { viewColumn: -2, lock: true });
});

test('openSessionsInActiveGroup: a conversation picked in a list goes where chat tabs are, else into the active group, unlocked; a new one does not', () => {
  const w = windowWith([1, [chat]], [2, [file], true]);
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: true, inActiveGroup: true }), { viewColumn: 1, lock: false }, 'a group with chat tabs comes first');
  assert.deepEqual(placeChat(w, isChat, { lock: false, fromList: true, inActiveGroup: true }), { viewColumn: 1, lock: false });
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: false, inActiveGroup: true }), { viewColumn: 1, lock: true });
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: true, inActiveGroup: false }), { viewColumn: 1, lock: true });
  const mixed = windowWith([1, [file, chat]], [2, [file]], [3, [chat], true]);
  assert.deepEqual(placeChat(mixed, isChat, { lock: true, fromList: true, inActiveGroup: true }), { viewColumn: 3, lock: false }, 'one of chat tabs alone first');
  const none = windowWith([1, [file]], [2, [file], true]);
  assert.deepEqual(placeChat(none, isChat, { lock: true, fromList: true, inActiveGroup: true }), { viewColumn: 2, lock: false }, 'no chat tabs: the active group');
  assert.deepEqual(placeChat(none, isChat, { lock: true, fromList: true, inActiveGroup: false }), { viewColumn: -2, lock: true }, 'off: a new group beside');
});

/* A window that records the commands run. */
const ranIn = (...groups) => {
  const w = windowWith(...groups);
  w.ran = [];
  w.commands = { executeCommand: async (c) => { w.ran.push(c); } };
  return w;
};
const mine = { kind: 'chat', mine: true };
const isMine = (t) => t.mine === true;
const LOCK = 'workbench.action.lockEditorGroup';

test('lockChatGroup locks the active group when the window\'s tabs show the new tab there among chat tabs alone', async () => {
  const w = ranIn([1, [file]], [2, [chat, mine], true]);
  assert.equal(await lockChatGroup(w, isChat, isMine), true);
  assert.deepEqual(w.ran, [LOCK]);
});

test('lockChatGroup locks before the window\'s tabs show the new tab, whatever group they still have as active', async () => {
  const w = ranIn([1, [file]], [2, [file], true]);
  assert.equal(await lockChatGroup(w, isChat, isMine), true, 'the tabs still have the group with the file in front');
  const next = ranIn([1, [file]], [2, [file]], [3, [chat], true]);
  assert.equal(await lockChatGroup(next, isChat, isMine), true, 'the tabs have the group of the conversation before it, not yet this one');
  assert.deepEqual([w.ran, next.ran], [[LOCK], [LOCK]]);
});

test('once the window\'s tabs show the new tab, a group with other tabs, or one not in front, is not locked', async () => {
  const among = ranIn([1, [file, mine], true]);
  assert.equal(await lockChatGroup(among, isChat, isMine), false);
  const behind = ranIn([1, [chat, mine]], [2, [file], true]);
  assert.equal(await lockChatGroup(behind, isChat, isMine), false);
  assert.deepEqual([among.ran, behind.ran], [[], []]);
});
