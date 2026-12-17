// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three of the message box's ways on a Claude Code page, as Claude Code's own panel has them: the program's built-in
 * commands named with "__" stay out of the command menu (src/engines/claude/mapper.js commandsOf); Up in an empty box
 * brings back the message sent before with the caret at its end (media/chat.js); and Ctrl+N where the chat sidebar is on
 * the screen and neither an editor nor the panel has the focus starts a new conversation there, by a context key the
 * sidebar sets while it is visible (src/host/chat-sidebar.js, package.json).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-h3-'));
const sidebarMod = require('../../src/host/chat-sidebar');
const { commandsOf } = require('../../../src/engines/claude/mapper');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

test('the program\'s built-in commands named with "__" are left out, a command of the user\'s or a plugin\'s with that name is kept', () => {
  const got = commandsOf([
    { name: '__remote-workflow', description: 'Run the workflow script', builtin: true },
    { name: 'compact', description: 'Compact the conversation', builtin: true },
    { name: '__mine', description: 'A command of the user\'s' },
    { name: 'review', description: 'Review', aliases: ['rv'] },
  ]);
  assert.deepStrictEqual(got.map((c) => c.name), ['compact', '__mine', 'review']);
  assert.deepStrictEqual(got[2], { name: 'review', description: 'Review', aliases: ['rv'] });
});

test('Up in an empty box puts a Claude Code page\'s caret at the end of the message brought back, and its box at the bottom; other pages keep theirs', () => {
  assert.match(PAGE, /const end = e\.key === 'ArrowUp' && AGENT !== 'Claude Code' \? 0 : step\.text\.length;\n\s+input\.setSelectionRange\(end, end\);\n\s+input\.dispatchEvent\(new Event\('input'\)\);\n\s+if \(AGENT === 'Claude Code'\) input\.scrollTop = input\.scrollHeight;/);
});

test('Ctrl+N in the sidebar holds while the view is on the screen, its page took the focus last and neither an editor nor the panel has the focus', () => {
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.newConversationFromPage' && k.key === 'ctrl+n');
  assert.deepStrictEqual(keys.map((k) => k.args.where), ['tab', 'sidebar'], 'the later of two that hold wins');
  assert.strictEqual(keys[1].when, 'isWorkspaceTrusted && agentTower.chat.sideBarActive && agentTower.chat.sidebarAhead && !editorFocus && !panelFocus && config.agentTower.chat.enableNewConversationShortcut && !agentTower.chat.sidebarCodex');
  assert.doesNotMatch(keys[1].when, /focusedView/, 'VS Code sets no focusedView for a webview view\'s page');
  assert.doesNotMatch(keys[0].when, /sideBarFocus|panelFocus|auxiliaryBarFocus|editorTextFocus/, 'the tab\'s looks at no focus, as Claude Code\'s for its panel in a tab');
});

test('the sidebar sets agentTower.chat.sideBarActive while its view is visible, and agentTower.chat.sidebarAhead while its page took the focus last', async () => {
  const editor = { resolveCustomEditor: async () => {} };
  const memo = { m: new Map(), get(k, d) { return this.m.has(k) ? this.m.get(k) : d; }, async update(k, v) { if (v === undefined) this.m.delete(k); else this.m.set(k, v); } };
  const s = sidebarMod.createChatSidebar({ vscode, editor, uriOf: (id) => vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` }),
    tabOf: () => null, memo, start: () => {}, log: () => {} });
  const key = 'agentTower.chat.sideBarActive';
  assert.strictEqual(control.state.context[key], undefined, 'not before the view is built');
  const view = control.view();
  s.provider.resolveWebviewView(view);
  await Promise.resolve();
  assert.strictEqual(control.state.context[key], true);
  view.setVisible(false);
  await Promise.resolve();
  assert.strictEqual(control.state.context[key], false);
  view.setVisible(true);
  await Promise.resolve();
  assert.strictEqual(control.state.context[key], true);
  const ahead = 'agentTower.chat.sidebarAhead';
  const opened = s.open('a1b2c3d4-0000-4000-8000-000000000001').catch(() => false);
  await Promise.resolve();
  assert.strictEqual(control.state.context[ahead], true, 'a conversation opened in it brings it in front');
  s.tabInFront();
  await Promise.resolve();
  assert.strictEqual(control.state.context[ahead], false, 'a chat tab came forward');
  s.pageFocused(null);
  await Promise.resolve();
  assert.strictEqual(control.state.context[ahead], false, 'a chat tab\'s page took the focus');
  await opened;
  view.dispose();
  await Promise.resolve();
  assert.strictEqual(control.state.context[key], false, 'gone with the view');
});
