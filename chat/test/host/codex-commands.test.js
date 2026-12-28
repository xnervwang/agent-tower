// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the extension offers Codex Settings, Open Codex config.toml, Log Out of Codex and Codex's MCP servers
 * (src/host/codex-commands.js, index.js, src/host/engine-source.js, package.json). test/parts/97e-codex-settings-ui.js
 * runs them against the Codex engine.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { COMMANDS, NO_LOG_OUT_KEY, accountLinks, mcpText, nextTier } = require('../../src/host/codex-commands');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const SOURCE = fs.readFileSync(path.join(ROOT, 'src', 'host', 'engine-source.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

test('the commands are in package.json, Log Out of Codex in the Command Palette of a trusted workspace but not where Codex offers no log out, the other three left out of it: /settings, Open config.toml in Codex Settings and the Speed rows of the model list run them', () => {
  for (const id of Object.values(COMMANDS)) {
    assert.ok(PKG.contributes.commands.some((c) => c.command === id && c.category === 'Agent Tower'), id);
    const when = id === COMMANDS.signOut ? `!${NO_LOG_OUT_KEY} && isWorkspaceTrusted` : 'false';
    assert.ok(PKG.contributes.menus.commandPalette.some((c) => c.command === id && c.when === when), id);
  }
  assert.deepEqual(Object.values(COMMANDS).map((id) => PKG.contributes.commands.find((c) => c.command === id).title),
    ['Codex Settings', 'Open Codex config.toml', 'Log Out of Codex', 'Cycle Codex Speed']);
});

test('a Codex tab has /settings and /mcp, the extension registers the commands, and Show MCP Servers lists Codex\'s', () => {
  assert.match(INDEX, /name: 'settings', description: 'Open Codex Settings/);
  assert.match(INDEX, /executeCommand\(`\$\{brand\.prefix\}\.openCodexSettings`, \{ sessionId: entry\.id, \.\.\.\(text === 'plugins' \? \{ section: 'plugins' \} : \{\}\) \}\)/,
    '/settings opens the tab for this conversation, at Plugins for a plugin a message names');
  assert.match(INDEX, /if \(name === 'mcp'\) return showMcp\(entry\.id\);/);
  assert.match(INDEX, /subs\.push\(\.\.\.codexCommands\.register\(\)\);/);
  assert.match(INDEX, /codexText: \(id\) => codexCommands\.mcpText\(id\),/, 'a Codex conversation gets its own list (src/host/mcp-servers.js picks it by the engine)');
  assert.match(SOURCE, /return agent\.engine === 'codex' \? require\('\.\/codex-commands'\)\.accountLinks\(r\) : r;/, 'Account & usage gets the links for Codex only');
});

test('Account & usage keeps the engine\'s Sign in and Log out links for Codex and has no Settings link, as Claude Code\'s part has none', () => {
  assert.deepEqual(accountLinks({ rows: [{ label: 'Sign-in', value: 'API key' }], links: [] }).links, [], 'no link of its own');
  assert.deepEqual(accountLinks({ rows: [], links: [{ label: 'Log out', command: COMMANDS.signOut, arguments: [] }, { label: 'Settings', command: COMMANDS.openSettings },
    { label: 'Usage page', command: 'x.usage' }] }).links.map((l) => l.label), ['Log out', 'Usage page'], 'the engine\'s Log out and its other links stay, a Settings link does not');
  assert.deepEqual(accountLinks({ rows: [], links: [{ label: 'Sign in', command: 'agentTower.chat.signIn', arguments: ['codex'] }] }).links.map((l) => l.label), ['Sign in']);
  assert.equal(accountLinks(null), null);
});

test('Show MCP Servers writes config.toml\'s servers, then the plugins\', each with its state', () => {
  const text = mcpText([{ name: 'echo', configured: true, enabled: true, status: 'connected', tools: [{ name: 't' }], command: 'echo-mcp', args: ['--stdio'] },
    { name: 'work_plan', configured: false, enabled: true, status: null, tools: [], pluginId: 'wp@m' }], { heading: 'Plan it', now: 0 });
  const lines = text.split('\n');
  assert.match(lines[0], /^Codex MCP servers \(Plan it\), /);
  assert.deepEqual(lines.slice(2, 7), ['In config.toml:', '  echo  Connected · 1 tool  echo-mcp --stdio', '', 'From plugins:', '  work_plan  Not started  from wp@m']);
  assert.match(mcpText([], {}), /In config\.toml:\n {2}\(none\)/);
});

test('Cycle Codex Speed goes Standard, then each speed, then Standard again', () => {
  const tiers = [{ id: 'fast' }, { id: 'ultrafast' }];
  assert.deepEqual([null, 'fast', 'ultrafast'].map((selected) => nextTier({ tiers, selected })), ['fast', 'ultrafast', null]);
  assert.equal(nextTier({ tiers, selected: 'gone' }), null, 'a speed no longer offered goes to standard');
});
