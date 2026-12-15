// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Small things made as Claude Code and Claude Code Plus have them: Claude Code Plus's reopenDroppedTabs carried over;
 * Rename and Mark as Unread not in a link's context menu; the day lines hidden with the times; Toggle Focus View in
 * the sidebar too.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { TAKEN } = require('../../src/host/plus-settings');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test("Claude Code Plus's reopenDroppedTabs is taken over", () => {
  assert.equal(TAKEN.reopenDroppedTabs, 'agentTower.chat.reopenDroppedTabs');
});

test('a link\'s context menu has no Rename or Mark as Unread', () => {
  const menu = PKG.contributes.menus['webview/context'];
  for (const id of ['agentTower.chat.renameConversation', 'agentTower.chat.markUnread']) {
    const entries = menu.filter((m) => m.command === id);
    assert.equal(entries.length, 2, `${id}: a Codex conversation's and the others'`);
    for (const entry of entries) assert.match(entry.when, /&& !agentTowerChatLink && !?agentTower\.chat\.codexInFront$/, id);
  }
});

test('with the times off the day lines go too', () => {
  assert.match(CSS, /body\[data-off~="timestamps"\] \.elapsed,\nbody\[data-off~="timestamps"\] \.day-line \{\n\s*display: none;/);
});

test('Toggle Focus View works from a chat in the sidebar, and the sidebar\'s history button closes its list', () => {
  const palette = PKG.contributes.menus.commandPalette.find((m) => m.command === 'agentTower.chat.toggleFocusView');
  assert.match(palette.when, /focusedView == 'agentTower\.chat\.sidebar' \|\| focusedView == 'agentTower\.chat\.sidebarSecondary'/);
  assert.match(INDEX, /return history\.show\(webview, \{ at: 'top', toggle: true \}\);/);
});

test('the walkthrough of the chat pages, and Open Walkthrough, which opens it', () => {
  const [walk] = PKG.contributes.walkthroughs;
  assert.equal(walk.id, 'agentTower.chatWalkthrough');
  assert.deepEqual(walk.steps.map((s) => s.id), ['agentTower.chatWalkthrough.start', 'agentTower.chatWalkthrough.chat', 'agentTower.chatWalkthrough.conversations']);
  for (const s of walk.steps) assert.ok(s.media && fs.existsSync(path.join(ROOT, '..', s.media.image)), `${s.id}: its picture is in the package`);
  assert.match(walk.steps[0].description, /\(command:agentTower\.chat\.newConversation\)/);
  assert.ok(PKG.contributes.commands.some((c) => c.command === 'agentTower.chat.openWalkthrough' && c.title === 'Open Walkthrough'));
  assert.match(INDEX, /executeCommand\('workbench\.action\.openWalkthrough',\n\s*`\$\{context\.extension \? context\.extension\.id : 'xnervwang\.agent-tower'\}#agentTower\.chatWalkthrough`, false\)/);
});
