// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Go to Next and Previous Prompt and Focus Last Message, as the Claude Code panel's commands of those names:
 * their keys in a chat tab and in the chat sidebar, the page each reaches, what the page is told and what it does.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const chatText = require('../ui/page-text');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const PAGE = chatText.script();

test('Ctrl+Alt+Down and Up (Cmd+Alt on macOS) go to the next and previous prompt in a chat tab and in the chat sidebar', () => {
  const k = PKG.contributes.keybindings;
  for (const [id, key, mac] of [['nextPrompt', 'ctrl+alt+down', 'cmd+alt+down'], ['previousPrompt', 'ctrl+alt+up', 'cmd+alt+up']]) {
    const keys = k.filter((x) => x.command === `agentTower.chat.${id}`);
    assert.deepEqual(keys.map((x) => [x.key, x.mac, x.args || null]), [[key, mac, null], [key, mac, { where: 'sidebar' }]], id);
    assert.equal(keys[0].when, "isWorkspaceTrusted && activeCustomEditorId == 'agentTower.chat.chat' && !agentTower.chat.sidebarAhead && !editorTextFocus && !sideBarFocus && !panelFocus && !auxiliaryBarFocus");
    /* VS Code names no focused view while the chat view's page has the keyboard, so the view's key also holds while the
       view is in front and neither an editor nor the panel area has the focus, as Toggle Focus View's does. */
    assert.equal(keys[1].when, "isWorkspaceTrusted && (focusedView == 'agentTower.chat.sidebar' || focusedView == 'agentTower.chat.sidebarSecondary' || agentTower.chat.sideBarActive && agentTower.chat.sidebarAhead && !editorFocus && !panelFocus)");
  }
  /* Go to Next and Previous Prompt are left out of the Command Palette, their keys running them; Focus Last Message is
     in it in a trusted workspace. */
  for (const [id, title, when] of [['nextPrompt', 'Go to Next Prompt', 'false'], ['previousPrompt', 'Go to Previous Prompt', 'false'],
    ['focusLastMessage', 'Focus Last Message', 'isWorkspaceTrusted']]) {
    assert.equal(PKG.contributes.commands.find((c) => c.command === `agentTower.chat.${id}`).title, title);
    assert.ok(PKG.contributes.menus.commandPalette.some((m) => m.command === `agentTower.chat.${id}` && m.when === when), id);
  }
});

test('each reaches the sidebar\'s page when its key was pressed there, else the chat tab in front, else the one used last', () => {
  assert.match(INDEX, /const pageMeant = \(arg\) => \{\n\s*const list = \[\.\.\.chats\];\n\s*const side = list\.find\(\(c\) => sidebar\.isSidebar\(c\.panel\)\) \|\| null;\n\s*if \(arg && arg\.where === 'sidebar' && side\) return side;/);
  assert.match(INDEX, /return \(id && list\.find\(\(c\) => c\.conversation && c\.conversation\.id === id && c !== side\)\) \|\| frontChat\(\);/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.nextPrompt`, \(arg\) => \{ const c = pageMeant\(arg\); if \(c\) c\.pageKey\(\{ type: 'step', dir: 1 \}\); return !!c; \}\)/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.previousPrompt`, \(arg\) => \{ const c = pageMeant\(arg\); if \(c\) c\.pageKey\(\{ type: 'step', dir: -1 \}\); return !!c; \}\)/);
  assert.match(INDEX, /if \(!c\) \{ tell\('No open conversation to focus\.'\); return false; \}\n\s*c\.panel\.reveal\(c\.panel\.viewColumn, false\);\n\s*c\.pageKey\(\{ type: 'focusLast' \}\);/);
  assert.match(PANEL, /pageKey\(msg\) \{\n\s*if \(this\.disposed \|\| !msg \|\| \(msg\.type !== 'step' && msg\.type !== 'focusLast' && msg\.type !== 'find'\)\) return;/);
});

test('the page steps as Claude Code\'s Next Prompt does, past the last message to the end, and puts the focus on its last message or reply shown', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'step'\) \{\n\s*stepTo\(m\.dir < 0 \? -1 : 1, true\);/);
  assert.match(PAGE, /const last = P\.lastMessage\(ordered\.filter\(\(e\) => log\.contains\(e\.el\)\)\);\n\s*if \(last\) \{ last\.el\.tabIndex = -1; last\.el\.focus\(\); \}/);
  const e = (kind, extra = {}) => ({ item: { kind, ...extra.item }, el: { hidden: !!extra.hidden } });
  const reply = e('text');
  assert.equal(P.lastMessage([e('user'), reply, e('tool'), e('figures')]), reply, 'a reply before the rows after it');
  const user = e('user');
  assert.equal(P.lastMessage([reply, user, e('text', { hidden: true })]), user, 'a hidden one is passed over');
  assert.equal(P.lastMessage([user, e('text', { item: { quiet: true } })]), user, 'and so is a quiet reply');
  assert.equal(P.lastMessage([e('tool')]), null);
  assert.equal(P.lastMessage([]), null);
});
