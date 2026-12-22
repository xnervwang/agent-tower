// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Rename Conversation and Mark as Unread, left out of the Command Palette as Fork Conversation is, a chat
 * tab's right-click menu running them: run with no argument, each takes the conversation of the tab in front.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const palette = (id) => PKG.contributes.menus.commandPalette.find((m) => m.command === id);

test('Rename Conversation is left out of the Command Palette, as Fork Conversation is: a chat tab\'s right-click menu and the editor title\'s ... menu run them', () => {
  assert.equal(palette('agentTower.chat.renameConversation').when, 'false');
  assert.equal(palette('agentTower.chat.forkConversation').when, 'false');
});

test('Mark as Unread is left out of the Command Palette: a chat tab\'s right-click menu runs it', () => {
  assert.equal(palette('agentTower.chat.markUnread').when, 'false');
});

test('run with no argument, as from the Command Palette, both take the conversation of the chat tab in front', () => {
  assert.match(INDEX, /if \(arg !== undefined && !\(arg && arg\.webview === ap\.VIEW_TYPE\)\) return '';\n\s*const tab = activeTab\(\);\n\s*return ap\.isChatTab\(tab\) \? ap\.sessionOfUri\(tab\.input\.uri\) : '';/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.renameConversation`, async \(arg, given\) => \{\n\s*const id = conversationOf\(arg\);/);
});
