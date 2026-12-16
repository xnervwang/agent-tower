// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for agentTower.chat.enableNewConversationShortcut, as the Claude Code panel's claudeCode.enableNewConversationShortcut:
 * the two Ctrl+N (Cmd+N) bindings of a chat tab and the chat sidebar hold only while it is on; off by default, as on the
 * Claude Code panel, so that Ctrl+N stays VS Code's New File until the user turns it on, and the setting is in the
 * handbook with that default.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const SETTINGS_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'settings.md'), 'utf8');
const CHAT_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');

test('the setting is a boolean, off by default as claudeCode.enableNewConversationShortcut is', () => {
  const p = PKG.contributes.configuration.properties['agentTower.chat.enableNewConversationShortcut'];
  assert.deepEqual([p.type, p.default], ['boolean', false]);
  assert.ok(SETTINGS_DOC.includes('| `agentTower.chat.enableNewConversationShortcut` | `false` |'));
  assert.ok(CHAT_DOC.includes('| `agentTower.chat.enableNewConversationShortcut` | `false` |'));
});

test('both Ctrl+N bindings of the chat pages hold only while it is on', () => {
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.newConversationFromPage' && k.key === 'ctrl+n');
  assert.equal(keys.length, 2);
  for (const k of keys) assert.match(k.when, / && config\.agentTower\.chat\.enableNewConversationShortcut\b/, k.args.where);
});
