// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show MCP Servers is not in the Command Palette, so a page reaches it only through its own /mcp. An Antigravity
 * conversation's page lists /mcp, which runs Show MCP Servers for that conversation (agy mcp list and the servers of its
 * plugins and workspace, src/host/mcp-servers.js), as a Codex page's and an OpenCode 1 page's /mcp do. In the page's
 * command menu, laid out as Claude Code's panel's, the row is MCP servers under Customize, described as a list: the
 * output shows the servers and says how to add one, it does not change them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
const LIST = INDEX.slice(INDEX.indexOf('pageCommands: () => {'), INDEX.indexOf('runPageCommand: (name, text) => {'));
const RUN = INDEX.slice(INDEX.indexOf('runPageCommand: (name, text) => {'), INDEX.indexOf('runPageCommand: (name, text) => {') + 4000);
const PKG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', 'package.json'), 'utf8'));

test('an Antigravity page lists /mcp, and /mcp runs Show MCP Servers for the page\'s conversation', () => {
  assert.match(LIST, /if \(engine === 'antigravity'\) list\.push\(\{ name: 'mcp', description: "List Antigravity's MCP servers", icon: 'server' \}\);/);
  assert.match(RUN, /if \(name === 'mcp'\) return showMcp\(entry\.id\);/);
  const hidden = PKG.contributes.menus.commandPalette.find((m) => m.command === 'agentTower.chat.showMcpServers');
  assert.equal(hidden && hidden.when, 'false', 'the command stays out of the Command Palette; the page is the way in');
});

test('an Antigravity page\'s command menu has MCP servers under Customize, described as a list of the servers', () => {
  const own = [{ name: 'mcp', description: "List Antigravity's MCP servers", icon: 'server' }];
  const items = C.slashItems([], own, '', { agentName: 'Antigravity', look: 'panel' });
  const row = items.find((i) => i.name === 'mcp');
  assert.ok(row, 'listed');
  assert.equal(row.section, 'Customize');
  assert.equal(row.label, 'MCP servers');
  assert.equal(row.note, 'Configured servers');
  /* The page's description is the row's tooltip: not the panel's "Configure", since this output changes nothing. */
  const typed = C.slashItems([], own, 'mcp', { agentName: 'Antigravity', look: 'panel' }).find((i) => i.name === 'mcp');
  assert.ok(typed, 'found by its name');
});
