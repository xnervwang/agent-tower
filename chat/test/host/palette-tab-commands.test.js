// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Rename Conversation and Mark as Unread in the Command Palette while a chat tab is in front, as the Claude
 * Code panel's Rename Session Tab and Mark as Unread are while its panel is: run from there, each takes the
 * conversation of the tab in front.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const palette = (id) => PKG.contributes.menus.commandPalette.find((m) => m.command === id);

test('Rename Conversation is in the Command Palette with a chat tab in front whose agent can rename, as Fork Conversation is', () => {
  assert.equal(palette('agentTower.chat.renameConversation').when, 'activeCustomEditorId == agentTower.chat.chat && agentTower.chat.canRename && isWorkspaceTrusted');
  assert.equal(palette('agentTower.chat.forkConversation').when, 'activeCustomEditorId == agentTower.chat.chat && agentTower.chat.canFork && isWorkspaceTrusted');
});

test('Mark as Unread is in the Command Palette with a chat tab in front', () => {
  assert.equal(palette('agentTower.chat.markUnread').when, 'activeCustomEditorId == agentTower.chat.chat && isWorkspaceTrusted');
});

test('run with no argument, as from the Command Palette, both take the conversation of the chat tab in front', () => {
  assert.match(INDEX, /if \(arg !== undefined && !\(arg && arg\.webview === ap\.VIEW_TYPE\)\) return '';\n\s*const tab = activeTab\(\);\n\s*return ap\.isChatTab\(tab\) \? ap\.sessionOfUri\(tab\.input\.uri\) : '';/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.renameConversation`, async \(arg, given\) => \{\n\s*const id = conversationOf\(arg\);/);
});
