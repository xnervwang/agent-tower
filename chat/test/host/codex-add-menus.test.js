// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the editor's entries that add to a conversation are offered, as the Claude Code panel and Codex's own extension
 * offer theirs. Add to Conversation, the Claude Code panel's Add to Chat, is on a file or folder in the Explorer and on
 * a changed file in the Source Control view for every agent, and in the editor's right-click menu as the Claude Code
 * panel's setup has it there, unless the chat page the editor's commands add to (the one used last) is a Codex
 * conversation's (agentTower.chat.codexChatLast). Then Codex's own take the editor's and a file tab's places: Add to
 * Codex Chat, which adds the lines selected or the cursor's line as Codex's command does, and Add File to Codex Chat.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { codexLines } = require('../../src/host/editor-entries');

const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));
const HOST = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const pos = (line, character) => ({ line, character });

test('Add to Codex Chat takes the lines selected, without a last line the selection ends at the start of, or the cursor\'s line', () => {
  assert.deepEqual(codexLines({ start: pos(4, 3), end: pos(4, 3), isEmpty: true }), { startLine: 5, endLine: 5 }, 'nothing selected: the cursor\'s line');
  assert.deepEqual(codexLines({ start: pos(1, 0), end: pos(3, 0), isEmpty: false }), { startLine: 2, endLine: 3 }, 'whole lines selected down to the next line\'s start');
  assert.deepEqual(codexLines({ start: pos(1, 2), end: pos(3, 4), isEmpty: false }), { startLine: 2, endLine: 4 });
  assert.deepEqual(codexLines({ start: pos(6, 1), end: pos(6, 9), isEmpty: false }), { startLine: 7, endLine: 7 });
  assert.match(HOST, /registerCommand\(`\$\{brand\.prefix\}\.addToCodexChat`, \(\) => \{[\s\S]{0,400}mentions\.refFor\(uri\.fsPath, \{ folders: folderPaths\(\), \.\.\.codexLines\(ed\.selection\) \}\);/);
});

test('package.json offers Add to Conversation where the Claude Code panel offers Add to Chat, and Codex\'s two where Codex does, for a Codex chat page', () => {
  const c = PKG.contributes;
  const menu = (where, command) => (c.menus[where] || []).filter((m) => m.command === command);
  const title = (command) => (c.commands.find((x) => x.command === command) || {}).title;
  assert.deepEqual([title('agentTower.chat.addToConversation'), title('agentTower.chat.addToCodexChat'), title('agentTower.chat.addFileToConversation')],
    ['Add to Conversation', 'Add to Codex Chat', 'Add File to Codex Chat']);
  assert.deepEqual(menu('editor/context', 'agentTower.chat.addToConversation').map((m) => [m.group, /!agentTower\.chat\.codexChatLast/.test(m.when)]), [['5_chat@3', true]],
    "in the editor, as the Claude Code panel's setup has it, while the chat page used last is not a Codex conversation's");
  assert.deepEqual(menu('editor/context', 'agentTower.chat.addToCodexChat').map((m) => [m.group, /agentTower\.chat\.codexChatLast/.test(m.when)]), [['codex', true]]);
  assert.deepEqual(menu('editor/title/context', 'agentTower.chat.addFileToConversation').map((m) => [m.group, /agentTower\.chat\.codexChatLast/.test(m.when)]), [['2_chat@2', true]]);
  for (const where of ['explorer/context', 'scm/resourceState/context']) {
    const m = menu(where, 'agentTower.chat.addToConversation');
    assert.equal(m.length, 1, where);
    assert.doesNotMatch(m[0].when, /codex/, `${where} for every agent`);
  }
  const palette = (command) => ((c.menus.commandPalette || []).find((m) => m.command === command) || {}).when;
  assert.equal(palette('agentTower.chat.addToCodexChat'), 'false', 'left out of the Command Palette: the editor\'s right-click menu runs it');
  assert.equal(palette('agentTower.chat.addFileToConversation'), 'false', 'left out of the Command Palette: a file tab\'s right-click menu runs it');
  assert.equal(palette('agentTower.chat.addToConversation'), 'false', 'left out of the Command Palette: the right-click menus above run it');
});

test('the Codex key follows the chat page the editor\'s commands add to: as one comes to the front and as one closes', () => {
  assert.match(HOST, /const CONTEXT_CODEX_ADDS = `\$\{brand\.prefix\}\.codexChatLast`;/);
  assert.match(HOST, /function noteAddTarget\(\) \{\n\s+const c = usedChat\(\);\n\s+const on = !!\(c && c\.conversation && c\.conversation\.engine === 'codex'\);/);
  assert.match(HOST, /const noteFront = \(\) => \{ if \(panel\.active\) \{ frontId = entry\.id; otherChatLast\(false\); noteAddTarget\(\); \} \};/);
  assert.match(HOST, /chats\.delete\(chat\); noteAddTarget\(\);/);
});
