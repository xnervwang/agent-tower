// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the slash commands a Codex conversation's page lists: /new and /goal in Codex's words, /mcp as "Show MCP
 * server status", no /archive, which Codex's own page does not have either; /rename, which the Claude Code panel lists,
 * in that panel's words, save on a sub-agent's page, whose header has no Rename either. /extension-settings is on every
 * agent's page, as the Claude Code panel's Settings section has it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const LIST = INDEX.slice(INDEX.indexOf('pageCommands: () => {'), INDEX.indexOf('runPageCommand: (name, text) => {'));

test('a Codex conversation\'s /new, /goal and /mcp are worded as Codex\'s own', () => {
  assert.match(LIST, /const codex = engine === 'codex';/);
  assert.match(LIST, /name: 'new', description: codex \? 'Start a blank chat in the same workspace' : `Start a new \$\{AGENTS\[engine\] \? `\$\{AGENTS\[engine\]\} ` : ''\}conversation`/);
  assert.match(LIST, /if \(codex\) list\.push\(\{ name: 'goal', description: 'Set a goal to keep pursuing'/);
  assert.match(LIST, /\{ name: 'mcp', description: 'Show MCP server status', icon: 'server' \}/);
  assert.doesNotMatch(LIST, /List Codex's MCP servers|Set a goal Codex keeps working toward/);
});

test('an open Codex conversation lists /rename in the Claude Code panel\'s words, save on a sub-agent\'s page, and no /archive; the other agents still do; every agent\'s lists /extension-settings', () => {
  assert.match(LIST, /const child = codex && typeof conv\.parent === 'function' && !!conv\.parent\(\);/);
  assert.match(LIST, /if \(!child && canRenameHere\(entry\.id\)\) list\.push\(\{ name: 'rename', description: codex \? 'Rename the current conversation' : 'Rename this conversation', icon: 'edit' \}\);/);
  assert.doesNotMatch(LIST, /standsByHere/, 'not the sidebar\'s one that waits for its first message alone');
  assert.match(LIST, /if \(!codex && archiving\.canArchive\(core\)\) list\.push\(\{ name: 'archive'/);
  assert.match(LIST, /\n\s*list\.push\(\{ name: 'extension-settings', description: engine === 'codex' \? "Open Agent Tower's settings" : 'Open extension settings', icon: 'gear' \}\);/);
  assert.equal((LIST.match(/name: 'rename'|name: 'archive'|name: 'extension-settings'/g) || []).length, 3, 'each listed once');
});

const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));
const entries = (where, id) => PKG.contributes.menus[where].filter((m) => m.command === id);

test('a Codex conversation has Mark as Unread and then Rename at the foot of its page\'s and its tab\'s menus; the others as before', () => {
  for (const where of ['webview/context', 'editor/title/context']) {
    /* On the page's own menu the other conversations have the panel's Mark Session as Unread and Rename Session Tab
       (claude-session-menu.test.js). */
    const page = where === 'webview/context';
    const unread = [...entries(where, 'agentTower.chat.markUnread'), ...(page ? entries(where, 'agentTower.chat.markSessionUnread') : [])];
    const rename = [...entries(where, 'agentTower.chat.renameConversation'), ...(page ? entries(where, 'agentTower.chat.renameSessionTab') : [])];
    const codex = (list) => list.find((m) => /agentTower\.chat\.codexInFront$|resourcePath in agentTower\.chat\.codexTabs$/.test(m.when) && !/!agentTower\.chat\.codexInFront/.test(m.when));
    const other = (list) => list.find((m) => m !== codex(list));
    assert.deepEqual([codex(unread).group, codex(rename).group], ['agentTower.codex@1', 'agentTower.codex@2'], where);
    assert.doesNotMatch(codex(unread).group, /^\d/, 'a group without a number goes after VS Code\'s numbered ones');
    /* On the page's own menu (webview/context) both are in the conversation's group after VS Code's Cut, Copy and
       Paste, Mark as Unread first, as on Claude Code's panel (claude-session-menu.test.js). */
    assert.match(other(unread).group, where === 'webview/context' ? /^7_agentTower\.session@1$/ : /^1_agentTower\.chat@3$/, where);
    assert.match(other(rename).group, where === 'webview/context' ? /^7_agentTower\.session@2$/ : /^1_agentTower\.chat@[01]$/, where);
    assert.match(other(unread).when, /agentTower\.chat\.codexInFront|resourcePath not in agentTower\.chat\.codexTabs/, where);
  }
});

test('a tab\'s Rename is there when that tab\'s own conversation can be renamed, not the tab in front', () => {
  for (const m of entries('editor/title/context', 'agentTower.chat.renameConversation')) {
    assert.match(m.when, /resourcePath in agentTower\.chat\.renamableTabs/);
    assert.doesNotMatch(m.when, /agentTower\.chat\.canRename/);
  }
  assert.match(INDEX, /for \(const g of vscode\.window\.tabGroups\.all\) for \(const tab of g\.tabs\) \{\n\s*if \(!ap\.isChatTab\(tab\)\) continue;\n\s*const sid = ap\.sessionOfUri\(tab\.input\.uri\) \|\| '';\n\s*if \(!sid\) continue;\n\s*if \(canRenameHere\(sid\)\) renamable\.push\(tab\.input\.uri\.path\);\n\s*if \(backend\.engineOf\(sid\) === 'codex'\) codexTabs\.push\(tab\.input\.uri\.path\);/);
  assert.match(INDEX, /vscode\.commands\.executeCommand\('setContext', CONTEXT_RENAME_TABS, renamable\)/);
  assert.match(INDEX, /const CONTEXT_CODEX_TABS = `\$\{brand\.prefix\}\.codexTabs`;/);
});
