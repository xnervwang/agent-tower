// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two parts of Claude Code's panel: a WebSearch call's row named "Web search" (the pages it lists:
 * claude-web-search.test.js), and the Status dialog with no second MCP section when the program's own status already
 * has one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test("a web search's row is named Web search", () => {
  assert.match(PAGE, /if \(item\.name === 'WebSearch'\) return \{ name: 'Web search', summary: String\(item\.summary \|\| ''\) \};/);
});

test("the Status dialog adds the MCP servers only where the program's status has none", () => {
  const mcpServers = [{ name: 'github', status: 'connected', tools: 3 }];
  const ownMcp = X.statusSections({ sections: [{ title: 'MCP servers', rows: [{ label: 'github', value: 'connected' }] }], mcpServers });
  assert.deepEqual(ownMcp.map((s) => s.title), ['MCP servers']);
  const none = X.statusSections({ sections: [{ title: 'Session', rows: [{ label: 'cwd', value: '/w' }] }], mcpServers });
  assert.deepEqual(none.map((s) => s.title), ['Session', 'MCP servers']);
});
