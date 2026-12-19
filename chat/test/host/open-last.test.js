// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Open, the editor title bar's button and the status bar's item, as the Claude Code panel's Open and its
 * ✻ Claude Code: the chat tab used last comes back to the front, a chat tab restored and not loaded yet opens, and only
 * with no chat tab open does a conversation start. What it does with agentTower.chat.preferredLocation and on a chat
 * tab's own title bar is in open-where.test.js.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('the editor title bar\'s button is Open, out of the Command Palette, and New Conversation keeps its own place', () => {
  const c = PKG.contributes;
  const cmd = c.commands.find((x) => x.command === 'agentTower.chat.openLastConversation');
  assert.equal(cmd.title, 'Agent Tower: Open');
  assert.deepEqual(cmd.icon, { light: 'chat/images/open-light.svg', dark: 'chat/images/open-dark.svg' });
  assert.ok(c.menus.commandPalette.some((m) => m.command === 'agentTower.chat.openLastConversation' && m.when === 'false'));
  assert.ok(c.menus['editor/title'].some((m) => m.command === 'agentTower.chat.openLastConversation' && m.group === 'navigation@0.5'));
  assert.ok(!c.commands.some((x) => x.command === 'agentTower.chat.newConversationInEditor'), 'the button\'s old command is gone');
  assert.ok(!INDEX.includes('newConversationInEditor'));
});

test('Open brings the chat tab used last back, else a restored tab, else starts a conversation', () => {
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.openLastConversation`, async \(arg\) => \{\n(?:.*\n){1,7}?\s*const chat = usedChat\(\);\n\s*if \(chat\) \{ chat\.panel\.reveal\(chat\.panel\.viewColumn, false\); return true; \}\n\s*const tab = vscode\.window\.tabGroups\.all\.flatMap\(\(g\) => g\.tabs\)\.find\(\(t\) => ap\.isChatTab\(t\)\);\n\s*if \(tab\) \{ await vscode\.commands\.executeCommand\('vscode\.openWith', tab\.input\.uri, ap\.VIEW_TYPE, \{ preview: false, viewColumn: tab\.group\.viewColumn \}\); return true; \}\n\s*return newConversation\(\);/);
});

test('with no chat tab open, the chat page Open and the commands that add to a conversation go to is not the empty sidebar\'s page for a new conversation', () => {
  const at = INDEX.indexOf('const usedChat = () => {');
  const body = INDEX.slice(at, INDEX.indexOf('\n  };', at));
  assert.ok(at > 0, 'usedChat is there');
  assert.match(body, /const c = frontChat\(\);\n\s*if \(!c \|\| !c\.conversation \|\| !sidebar\.isSidebar\(c\.panel\)\) return c;/, 'a page that is not the sidebar\'s is the one used');
  assert.match(body, /standby = sidebar\.standbyOne\(\);/);
  assert.match(body, /if \(!standby \|\| c\.conversation\.id !== standby\) return c;\n\s*return vscode\.window\.tabGroups\.all\.flatMap\(\(g\) => g\.tabs\)\.some\(\(t\) => ap\.isChatTab\(t\)\) \? c : null;/,
    'the sidebar\'s page for a new conversation counts only while a chat tab is open; with none, a conversation starts in a tab');
  assert.match(INDEX, /async function toFrontChat\(fn, pick = usedChat\) \{\n\s*let chat = pick\(\);/, 'the commands that add a file or a reference use it');
});

test('the status bar has Agent Tower at its right, which runs Open, shown once the workspace is trusted', () => {
  assert.match(INDEX, /const openItem = vscode\.window\.createStatusBarItem\(`\$\{brand\.prefix\}\.open`, vscode\.StatusBarAlignment \? vscode\.StatusBarAlignment\.Right : 2, 0\);/);
  assert.match(INDEX, /openItem\.text = `\$\(comment-discussion\) \$\{brand\.displayName\}`;\n\s*openItem\.tooltip = `Open \$\{brand\.displayName\} Chat`;\n\s*openItem\.command = `\$\{brand\.prefix\}\.openLastConversation`;/);
  /* A screen reader says its name and what it does, as for ✻ Claude Code, rather than the icon's name before them. */
  assert.match(INDEX, /openItem\.accessibilityInformation = \{ label: `\$\{brand\.displayName\}, Open \$\{brand\.displayName\} Chat` \};/);
  assert.match(INDEX, /const paintOpenItem = \(\) => \{ if \(vscode\.workspace\.isTrusted !== false\) openItem\.show\(\); else openItem\.hide\(\); \};/);
  assert.match(INDEX, /subs\.push\(vscode\.workspace\.onDidGrantWorkspaceTrust\(paintOpenItem\)\);/);
});
