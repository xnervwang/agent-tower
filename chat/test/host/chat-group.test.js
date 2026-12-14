// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { chatColumn, placeChat } = require('../../src/host/chat-group');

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

test('lockEditorGroups on: a group of chat tabs alone, else an empty group, else a new group beside, and only a group it takes is locked', () => {
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [chat]]), isChat, { lock: true }), { viewColumn: 2, lock: false }, 'a group of chats takes it as it is');
  assert.deepEqual(placeChat(windowWith([1, [], true]), isChat, { lock: true }), { viewColumn: 1, lock: true }, 'an empty window: its group, locked');
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [], true]), isChat, { lock: true }), { viewColumn: 2, lock: true });
  assert.deepEqual(placeChat(windowWith([1, [file, chat], true]), isChat, { lock: true }), { viewColumn: -2, lock: true }, 'a chat among files does not count: a new group beside');
  assert.deepEqual(placeChat(windowWith([1, [file]], [2, [file], true]), isChat, { lock: true }), { viewColumn: -2, lock: true });
});

test('openSessionsInActiveGroup: a conversation picked in a list goes into the active group, unlocked; a new one does not', () => {
  const w = windowWith([1, [chat]], [2, [file], true]);
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: true, inActiveGroup: true }), { viewColumn: 2, lock: false });
  assert.deepEqual(placeChat(w, isChat, { lock: false, fromList: true, inActiveGroup: true }), { viewColumn: 2, lock: false });
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: false, inActiveGroup: true }), { viewColumn: 1, lock: false });
  assert.deepEqual(placeChat(w, isChat, { lock: true, fromList: true, inActiveGroup: false }), { viewColumn: 1, lock: false });
});
