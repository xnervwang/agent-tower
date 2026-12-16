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
const pack = require('../../../shared/build/pack-vsix');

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
  assert.deepEqual(walk.steps.map((s) => s.id), ['agentTower.chatWalkthrough.welcome', 'agentTower.chatWalkthrough.start',
    'agentTower.chatWalkthrough.chat', 'agentTower.chatWalkthrough.conversations']);
  const rules = pack.ignoreRules(path.join(ROOT, '..'));
  const shipped = (rel) => fs.existsSync(path.join(ROOT, '..', rel)) && !pack.ignored(rules, rel);
  for (const s of walk.steps) {
    const file = s.media && (s.media.image || s.media.markdown);
    assert.ok(file && shipped(file), `${s.id}: its media is in the package`);
    if (!s.media.markdown) continue;
    const md = fs.readFileSync(path.join(ROOT, '..', file), 'utf8');
    const pictures = [...md.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]);
    assert.ok(pictures.length, `${s.id}: its markdown shows a picture`);
    for (const p of pictures) assert.ok(shipped(path.posix.join(path.posix.dirname(file), p)), `${s.id}: ${p} is in the package`);
  }
  /* Claude Code's first step introduces it, with no button; this one says that Agent Tower runs three agents. */
  const [welcome, start] = walk.steps;
  assert.doesNotMatch(welcome.description, /\(command:/);
  assert.equal(welcome.completionEvents, undefined);
  for (const agent of ['Claude Code', 'Codex', 'OpenCode']) assert.ok(welcome.description.includes(agent), `the first step names ${agent}`);
  assert.match(start.description, /\(command:agentTower\.chat\.newConversation\)/);
  assert.ok(PKG.contributes.commands.some((c) => c.command === 'agentTower.chat.openWalkthrough' && c.title === 'Open Walkthrough'));
  assert.match(INDEX, /openWalkthrough\(vscode,\n\s*`\$\{context\.extension \? context\.extension\.id : 'xnervwang\.agent-tower'\}#agentTower\.chatWalkthrough`\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'src', 'host', 'walkthrough.js'), 'utf8'), /executeCommand\('workbench\.action\.openWalkthrough', id, false\)/,
    'by VS Code\'s Open Walkthrough in the active group, as Claude Code\'s');
});
