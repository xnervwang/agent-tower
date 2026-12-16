// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Ctrl+F in a Codex chat tab, which opens the page's own find bar in place of VS Code's find box once the
 * Codex page has said it has one, as on Codex's own page: the key's condition, Find in Conversation, the 'find' the page
 * gets and the context key the page's 'ownFind' sets.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('Ctrl+F runs Find in Conversation in a Codex tab only once its page has its own find bar', () => {
  /* Its other half, a Claude Code or OpenCode tab with the keyboard outside its page, is find-bar-key.test.js's. */
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.findInConversation');
  assert.deepEqual(keys, [{ command: 'agentTower.chat.findInConversation', key: 'ctrl+f', mac: 'cmd+f',
    when: "isWorkspaceTrusted && activeCustomEditorId == 'agentTower.chat.chat' && (agentTower.chat.codexTabInFront && agentTower.chat.codexOwnFind || agentTower.chat.findBarTabInFront && !editorTextFocus && !sideBarFocus && !panelFocus && !auxiliaryBarFocus)" }]);
  assert.equal(PKG.contributes.menus.commandPalette.find((m) => m.command === 'agentTower.chat.findInConversation').when, 'false', 'not in the Command Palette');
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.findInConversation`, \(arg\) => \{ const c = pageMeant\(arg\); if \(c\) c\.pageKey\(\{ type: 'find' \}\); return !!c; \}\)/);
});

test('the page gets find, and its ownFind reaches the extension', () => {
  const panel = createFakePanel();
  let told = 0;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond: () => {}, now: () => 1000, onOwnFind: () => { told += 1; } });
  try {
    chat.pageKey({ type: 'find' });
    panel.fromPage({ type: 'ready' });
    assert.ok(panel.posted.some((m) => m.type === 'find'), 'a find asked before the page was ready waits for it');
    panel.fromPage({ type: 'ownFind' });
    assert.equal(told, 1);
  } finally { panel.dispose(); }
  assert.match(INDEX, /onOwnFind: \(\) => \{\n\s*if \(conv\.engine !== 'codex' \|\| codexOwnFind\) return;\n\s*codexOwnFind = true;\n\s*Promise\.resolve\(vscode\.commands\.executeCommand\('setContext', `\$\{brand\.prefix\}\.codexOwnFind`, true\)\)/,
    'the context key, set once and only for a Codex page');
});
