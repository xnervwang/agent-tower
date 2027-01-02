// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a sent slash command's name (media/page-extras.js sentCommandName, media/chat.js userWords,
 * media/claude-sent-command.css): as Claude Code's panel's new look draws it, the name of a known command a message of
 * yours starts with is in the command font, nine tenths of the chat font at weight 600 in the editor's font, the words
 * after it as any message's; any other message, and a Codex page's, is drawn as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');
const { at: pageAt } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-sent-command.css'), 'utf8');
const agent = [{ name: 'compact' }, { name: 'rename' }, { name: 'plugin:skill' }];
const page = [{ name: 'fork' }, { name: 'goal' }];

test('a message that starts with a known command gives its name with the slash', () => {
  assert.equal(X.sentCommandName('/rename', [agent, page]), '/rename');
  assert.equal(X.sentCommandName('/rename new title', [agent, page]), '/rename');
  assert.equal(X.sentCommandName('/fork go on', [agent, page]), '/fork', "the page's command too");
  assert.equal(X.sentCommandName('/Compact', [agent, page]), '/Compact', 'matched without case, drawn as typed');
  assert.equal(X.sentCommandName('/plugin:skill x', [agent, page]), '/plugin:skill');
});

test('any other message gives nothing', () => {
  assert.equal(X.sentCommandName('/unknown', [agent, page]), '');
  assert.equal(X.sentCommandName('/renamed', [agent, page]), '', 'a longer word is not the command');
  assert.equal(X.sentCommandName(' /rename', [agent, page]), '', 'only at the start');
  assert.equal(X.sentCommandName('please /rename', [agent, page]), '');
  assert.equal(X.sentCommandName('/rename/x', [agent, page]), '');
  assert.equal(X.sentCommandName('', [agent, page]), '');
  assert.equal(X.sentCommandName('/rename', []), '');
  assert.equal(X.sentCommandName(null, null), '');
});

test('the page draws the name in a span of its own before the words, on every page but Codex\'s', () => {
  assert.match(PAGE, /const cmd = LOOK === 'panel' \? X\.sentCommandName\(s, \[commands, hostCommands\], recorded\) : '';/);
  assert.match(PAGE, /const name = el\('span', 'sent-cmd', cmd\);\n {6}name\.dataset\.commandName = cmd\.slice\(1\);\n {6}out\.push\(name\);\n {6}at = cmd\.length;/);
  assert.match(PAGE, /for \(const m of marks\) \{\n {6}if \(m\.start < at\) continue;/, 'a mark inside the name is left out');
});

test('the name is in the panel\'s command font, and the page loads the sheet', () => {
  assert.match(CSS, /body\[data-look="panel"\] \.msg\.user \.sent-cmd\[data-command-name\],\nbody\[data-look="panel"\] #pinned \.pinned-text \.sent-cmd\[data-command-name\] \{\n {2}font: 600 calc\(var\(--vscode-chat-font-size, 13px\) \* \.9\) \/ 1 var\(--vscode-editor-font-family, monospace\);\n {2}margin-inline-end: 2px;\n\}/);
  assert.ok(pageAt('claude-sent-command.css') > pageAt('chat.css'), 'after chat.css');
});
