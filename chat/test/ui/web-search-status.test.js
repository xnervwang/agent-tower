// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two more of Claude Code's panel: a WebSearch call's row named "Web search" with its pages listed, and the Status
 * dialog with no second MCP section where the program's own status has one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const X = require('../../media/claude-extras.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

test("a web search's pages come from its Links line", () => {
  const result = 'Web search results for query: "vscode walkthrough"\n\nLinks: [{"title":"Walkthroughs","url":"https://code.visualstudio.com/api/ux-guidelines/walkthroughs"},{"title":"","url":"https://www.example.com/a"},{"title":"bad","url":"ftp://x"}]\n\nSummary text.';
  assert.deepEqual(P.searchHits(result), [
    { title: 'Walkthroughs', url: 'https://code.visualstudio.com/api/ux-guidelines/walkthroughs', host: 'code.visualstudio.com' },
    { title: '', url: 'https://www.example.com/a', host: 'example.com' },
  ]);
  assert.deepEqual(P.searchHits('no links here'), []);
  assert.deepEqual(P.searchHits('Links: [not json'), []);
  assert.equal(P.HITS_SHOWN, 4);
  assert.match(PAGE, /if \(item\.name === 'WebSearch'\) return \{ name: 'Web search', summary: String\(item\.summary \|\| ''\) \};/);
  assert.match(PAGE, /if \(item\.name === 'WebSearch' && AGENT === 'Claude Code'\) paintHits\(entry, item\);/);
});

test("the Status dialog adds the MCP servers only where the program's status has none", () => {
  const mcpServers = [{ name: 'github', status: 'connected', tools: 3 }];
  const ownMcp = X.statusSections({ sections: [{ title: 'MCP servers', rows: [{ label: 'github', value: 'connected' }] }], mcpServers });
  assert.deepEqual(ownMcp.map((s) => s.title), ['MCP servers']);
  const none = X.statusSections({ sections: [{ title: 'Session', rows: [{ label: 'cwd', value: '/w' }] }], mcpServers });
  assert.deepEqual(none.map((s) => s.title), ['Session', 'MCP servers']);
});
