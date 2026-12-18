// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the commands and the setting Codex Plus shows as Codex's own extension does: New Codex Conversation in a
 * Tab; Open Codex Sidebar, Add to Conversation, Add to Codex Chat and Add File to Codex Chat in the Command Palette; a Codex
 * conversation's rename box; and the reply images setting kept for the whole machine.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'chat', 'index.js'), 'utf8');
const SETTINGS_DOC = fs.readFileSync(path.join(ROOT, 'docs', 'settings.md'), 'utf8');
const command = (id) => PKG.contributes.commands.find((c) => c.command === id);
const palette = (id) => PKG.contributes.menus.commandPalette.find((m) => m.command === id);
const PROPS = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties));

test('New Codex Conversation in a Tab names its command and the editor title bar button that runs it', () => {
  assert.equal(command('agentTower.chat.newCodexConversation').title, 'New Codex Conversation in a Tab');
  assert.ok(PKG.contributes.menus['editor/title'].some((m) => m.command === 'agentTower.chat.newCodexConversation'), 'the button runs that command');
  assert.match(SETTINGS_DOC, /\| \*\*New Codex Conversation in a Tab\*\* \|/);
});

test('Open Codex Sidebar, Add to Conversation, Add to Codex Chat and Add File to Codex Chat are in the Command Palette', () => {
  assert.equal(palette('agentTower.chat.openCodexSidebar').when, 'agentTower.chat.codexFound && isWorkspaceTrusted');
  assert.equal(palette('agentTower.chat.addToConversation').when, 'editorIsOpen && isWorkspaceTrusted');
  assert.equal(palette('agentTower.chat.addToCodexChat').when, 'editorIsOpen && agentTower.chat.codexChatLast && isWorkspaceTrusted');
  assert.equal(palette('agentTower.chat.addFileToConversation').when, 'editorIsOpen && agentTower.chat.codexChatLast && isWorkspaceTrusted');
});

test('a Codex conversation\'s rename box asks for a new title for this Codex conversation', () => {
  assert.match(INDEX, /const codexBox = backend\.engineOf\(id\) === 'codex';\n\s*const prompt = codexBox \? 'A new title for this Codex conversation' : 'Rename session tab';\n\s*const empty = codexBox \? 'Enter a title\.' : 'Enter a session name';\n\s*const title = typeof given === 'string' && plainTitle\(given\)\.trim\(\) \? given\n\s*: await vscode\.window\.showInputBox\(\{ prompt, value: /);
});

test('the reply images setting is kept for the whole machine, as Codex Plus keeps it', () => {
  assert.equal(PROPS['agentTower.chat.replyImages'].scope, 'application');
  assert.equal(PROPS['agentTower.chat.timestamps'].scope, undefined, 'the page\'s look may be set for a workspace, as Codex Plus\'s was');
});
