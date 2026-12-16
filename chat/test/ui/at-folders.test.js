// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a folder in the @ list: the page shows it with a folder icon and puts @<folder>/ in the message box, and the
 * panel sends it as a folder (FileRef.mimeType application/x-directory), which OpenCode lists and Claude Code and Codex
 * read by its path.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

test('a folder in the @ list has a folder icon, its name with a / after it, and goes in as @<folder>/', () => {
  assert.match(PAGE, /row\.append\(icon\(it\.folder \? 'folder' : 'file'\), matchName\('', it\.folder \? `\$\{it\.name\}\/` : it\.name, typed, 'menu-name', true\)/,
    'written "expenses/", as Claude Code\'s panel lists a folder');
  assert.match(PAGE, /const token = it\.folder \? `@\$\{it\.rel\}\/` : `@\$\{it\.rel\}`;/);
  assert.match(PAGE, /picked\.push\(\{ path: it\.path, rel: it\.rel, name: it\.name, \.\.\.\(it\.folder \? \{ token, folder: true \} : \{\}\) \}\);/, 'its token is how it is found in the text when the message goes');
  const groups = [].concat(PKG.contributes.configuration);
  const setting = groups.find((c) => c.properties && c.properties['agentTower.chat.respectGitIgnore']).properties['agentTower.chat.respectGitIgnore'];
  assert.equal(setting.default, true);
});

test('a folder sent with a message goes as a folder, a file as a file', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-at-folder-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  const conversation = createFakeConversation({ turns: [] });
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  try {
    const extra = chat.extraOf({ files: [{ path: dir, name: path.basename(dir) }, { path: path.join(dir, 'a.txt'), name: 'a.txt' }, { path: path.join(dir, 'gone'), name: 'gone' }] });
    assert.deepEqual(extra.files, [{ path: dir, name: path.basename(dir), mimeType: 'application/x-directory' }, { path: path.join(dir, 'a.txt'), name: 'a.txt' }, { path: path.join(dir, 'gone'), name: 'gone' }]);
  } finally { chat.dispose(); }
});
