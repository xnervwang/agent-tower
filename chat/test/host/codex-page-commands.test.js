// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the slash commands a Codex conversation's page lists, as Codex's own page lists them: /new and /goal in its
 * words, /mcp as "Show MCP server status", and no /rename, /archive or /extension-settings.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const LIST = INDEX.slice(INDEX.indexOf('pageCommands: () => {'), INDEX.indexOf('runPageCommand: (name, text) => {'));

test('a Codex conversation\'s /new, /goal and /mcp are worded as Codex\'s own', () => {
  assert.match(LIST, /const codex = engine === 'codex';/);
  assert.match(LIST, /name: 'new', description: codex \? 'Start a blank chat in the same workspace' : `Start a new \$\{AGENTS\[engine\] \|\| AGENTS\.opencode\} conversation`/);
  assert.match(LIST, /if \(codex\) list\.push\(\{ name: 'goal', description: 'Set a goal to keep pursuing'/);
  assert.match(LIST, /\{ name: 'mcp', description: 'Show MCP server status', icon: 'server' \}/);
  assert.doesNotMatch(LIST, /List Codex's MCP servers|Set a goal Codex keeps working toward/);
});

test('a Codex conversation lists no /rename, /archive or /extension-settings; the other agents still do', () => {
  assert.match(LIST, /if \(!codex && canRenameHere\(entry\.id\)\) list\.push\(\{ name: 'rename'/);
  assert.match(LIST, /if \(!codex && archiving\.canArchive\(core\)\) list\.push\(\{ name: 'archive'/);
  assert.match(LIST, /if \(!codex\) list\.push\(\{ name: 'extension-settings', description: "Open Agent Tower's settings", icon: 'gear' \}\);/);
  assert.equal((LIST.match(/name: 'rename'|name: 'archive'|name: 'extension-settings'/g) || []).length, 3, 'each listed once');
});
