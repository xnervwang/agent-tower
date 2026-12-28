// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor title bar's Codex button while agentTower.chat.tabBarButton is `sidebar`: its hover is the command's title
 * (VS Code leaves a command's category out of a title bar button's hover), and it reads as Codex's own button on that
 * bar does, Open Codex Sidebar, after the brand that keeps the two buttons' names apart.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const c = pkg.contributes;
const command = (id) => c.commands.find((x) => x.command === id);
/* The title of Codex's own command behind its title bar button. */
const CODEX_OWN = 'Open Codex Sidebar';
const BRAND = 'Agent Tower: ';

test('the sidebar Codex button is named Open Codex Sidebar after the Agent Tower brand', () => {
  const button = c.menus['editor/title'].find((m) => m.command === 'agentTower.chat.tabBarOpenCodexSidebar');
  assert.ok(button, 'the button is on the editor title bar');
  assert.match(button.when, /config\.agentTower\.chat\.tabBarButton == 'sidebar'/);
  const cmd = command('agentTower.chat.tabBarOpenCodexSidebar');
  assert.equal(cmd.category, undefined, 'the brand is in the title, since a title bar button\'s hover shows no category');
  assert.ok(cmd.title.startsWith(BRAND), cmd.title);
  assert.equal(cmd.title.slice(BRAND.length), CODEX_OWN, 'after the brand, the hover reads as Codex\'s own button');
  assert.notEqual(cmd.title, CODEX_OWN, 'the hover differs from Codex\'s own button beside it');
});

test('the tabBarButton setting names the button as its title reads', () => {
  const props = Object.assign({}, ...[].concat(c.configuration).map((s) => s.properties || {}));
  const setting = props['agentTower.chat.tabBarButton'];
  assert.ok(setting, 'the setting is there');
  const title = command('agentTower.chat.tabBarOpenCodexSidebar').title;
  assert.ok(setting.markdownDescription.includes(`With \`sidebar\`, the Codex button runs ${title} `), setting.markdownDescription);
});
