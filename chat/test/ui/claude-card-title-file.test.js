// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The file a Claude Code request card's title names, and what the card has under its answers, as the Claude Code
 * panel's new look draws them: the file's name runs on in the title's lines after "Allow write to" rather than in a
 * block of its own (media/claude-look.css); its name is what follows the path's last separator, a backslash being one
 * only for a Windows folder (media/claude-request-card.js nameOfFile); and an open card has no View diff line under its
 * answers (media/chat.js), the change opening by itself in the order the requests came.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RC = require(path.join(ROOT, 'media', 'claude-request-card.js'));
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');
const PAGE = chatText.script();
const LOOK = fs.readFileSync(path.join(ROOT, 'media', 'claude-look.css'), 'utf8');
const FOLDED = fs.readFileSync(path.join(ROOT, 'media', 'claude-folded-dot.css'), 'utf8');

test("the title's file runs on in its lines, a tool's name alone being a block of balanced lines", () => {
  assert.match(LOOK, /\.perm-title \.tool-name \{\s*display: inline-block;\s*text-wrap: balance;\s*\}/);
  assert.match(LOOK, /\.permission:not\(\.settled\) \.perm-title \.tool-name:has\(> \.perm-file\) \{\s*display: inline;\s*text-wrap: inherit;\s*\}/);
  assert.ok(LOOK.indexOf('.tool-name:has(> .perm-file)') > LOOK.indexOf('.perm-title .tool-name {'), 'after the rule it overrides');
  /* The page marks the file's name as a file (toolNameOf). */
  assert.match(PAGE, /if \(named\) toolName\.append\(el\('span', 'perm-file', lines\.file\), document\.createTextNode\('\?'\)\);/);
  assert.doesNotMatch(FOLDED, /a block of balanced lines only while the card is open \(claude-look/);
});

test("the title names a file by what follows its path's last separator, a backslash one only for a Windows folder", () => {
  const posix = false, win = true, none = null;
  assert.equal(RC.nameOfFile('/w/proj/dir/we\\ird.txt', posix), 'we\\ird.txt');
  assert.equal(RC.nameOfFile('/w/proj/dir/we\\ird.txt', none), 'we\\ird.txt');
  assert.equal(RC.nameOfFile('/w/proj/dir/we\\ird.txt', win), 'ird.txt');
  assert.equal(RC.nameOfFile('C:\\ws\\created\\notes.txt', win), 'notes.txt');
  assert.equal(RC.nameOfFile('C:\\ws\\created\\notes.txt', none), 'notes.txt', 'a Windows path on a page with no folder');
  assert.equal(RC.nameOfFile('C:/ws/created/notes.txt', win), 'notes.txt');
  assert.equal(RC.nameOfFile('\\\\server\\share\\notes.txt', none), 'notes.txt');
  assert.equal(RC.nameOfFile('/w/proj/notes.txt', posix), 'notes.txt');
  assert.equal(RC.nameOfFile('notes.txt', posix), 'notes.txt');
  assert.equal(RC.nameOfFile('/w/proj/dir/', posix), '', 'a path that ends with a slash names nothing, as on the panel');
  /* The page asks so for an edit, a write and a read, by whether its folder is a Windows one, or none. */
  assert.equal((PAGE.match(/RC\.nameOfFile\(req\.path, CWDS\.length \? winCwds\.length > 0 : null\)/g) || []).length, 2);
});

test('an open card on a Claude Code page in the new look has no View diff line', () => {
  assert.match(PAGE, /const opensItself = hook\('changeOpensItself'\);\n\s*entry\.diffBtn\.hidden = !req\.hasDiff \|\| \(!!opensItself && opensItself\(decided, NEW_LOOK\)\);/);
  assert.match(PAGE, /function changeOpensItself\(decided, newLook\) \{\n\s*return !decided && newLook;/);
  assert.equal(pageHook({ AGENT: 'OpenCode' })('changeOpensItself'), null, 'a Claude Code page alone');
  /* The change opens by itself instead (chat-panel.js followQueue). */
  const HOST = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(HOST, /followQueue\(before, ev\) \{/);
});
