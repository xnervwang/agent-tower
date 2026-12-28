// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * New Antigravity Conversation (agentTower.chat.newAntigravityConversation), as each agent has a command of its own that
 * starts it whatever agentTower.chat.engine says: contributed with the others, left out of the Command Palette (the
 * Conversations sidebar's New bar and /new start one), and registered by the chat pages to start an Antigravity
 * conversation in a tab.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const ID = 'agentTower.chat.newAntigravityConversation';

test('the command is contributed between Codex\'s and OpenCode\'s, and left out of the Command Palette: the Conversations sidebar\'s New bar and /new start an Antigravity conversation', () => {
  const commands = PKG.contributes.commands;
  assert.deepEqual(commands.find((c) => c.command === ID), { command: ID, title: 'New Antigravity Conversation', category: 'Agent Tower' });
  const at = (id) => commands.findIndex((c) => c.command === id);
  assert.ok(at('agentTower.chat.newCodexConversation') < at(ID) && at(ID) < at('agentTower.chat.newOpenCodeConversation'));
  assert.deepEqual(PKG.contributes.menus.commandPalette.filter((m) => m.command === ID), [{ command: ID, when: 'false' }]);
});

test('the chat pages register it to start an Antigravity conversation in a tab', () => {
  const index = fs.readFileSync(path.join(ROOT, 'chat', 'index.js'), 'utf8');
  assert.match(index, /registerCommand\(`\$\{brand\.prefix\}\.newAntigravityConversation`, \(\) => newConversationId\(\{ engine: 'antigravity', user: true \}\)\.then\(\(id\) => inNewTab\(!!id\)\)\)/);
});
