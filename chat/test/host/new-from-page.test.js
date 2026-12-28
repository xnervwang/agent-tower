// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js with the window tests' fake backend: Ctrl+N (Cmd+N) where a chat page has focus starts a new
 * conversation with the agent of the one shown, as Claude Code's and Codex's own panels do, and its key bindings hold
 * only where a chat page has focus, so that Ctrl+N elsewhere still opens a new file.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-from-page-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
/* No agent program is found, so no real Claude Code or Codex runs: the agent tried is the one the status bar names, or
   the one the dialog of an agent not installed names. */
process.env.PATH = fs.mkdtempSync(path.join(os.tmpdir(), 'na-from-page-path-'));
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const AGENT = { 'Claude Code': 'claude', Codex: 'codex', OpenCode: 'opencode' };
const records = () => { try { return JSON.parse(fs.readFileSync(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json'), 'utf8')).sessions; } catch (_) { return {}; } };

test('Ctrl+N on a chat page starts a conversation with the agent of the one shown; with none shown, the agent New Conversation would start', async () => {
  extension.activate(context);
  const agentOf = async (command, arg) => {
    const from = control.state.progress.length;
    const fromSaid = control.state.said.length;
    await control.state.handlers[command](arg);
    const title = control.state.progress.slice(from).map((o) => String(o.title || '')).find((t) => /^Starting a new /.test(t)) || '';
    const m = /^Starting a new (.+) conversation$/.exec(title);
    /* An agent whose program is not found here asks how to install it, naming it, in place of starting (src/host/agent-install.js). */
    const asked = control.state.said.slice(fromSaid).map((x) => /^(.+) is not installed\.$/.exec(x.message)).find(Boolean);
    return m ? AGENT[m[1]] || m[1] : asked ? AGENT[asked[1]] || asked[1] : `none: ${title}`;
  };
  await control.state.handlers['agentTower.chat.newOpenCodeConversation']();
  const shown = Object.keys(records())[0];
  assert.ok(shown, 'an OpenCode conversation to show');
  control.state.config['agentTower.chat.engine'] = 'codex';
  control.setTabs([control.chatTab(shown)], 0);
  assert.strictEqual(await agentOf('agentTower.chat.newConversationFromPage', { where: 'tab' }), 'opencode', 'the agent of the tab in front, not the engine setting\'s');
  control.setTabs([control.fileTab('/w/a.txt')], 0);
  assert.strictEqual(await agentOf('agentTower.chat.newConversationFromPage', { where: 'tab' }), 'codex', 'no chat tab in front: as New Conversation');
  assert.strictEqual(await agentOf('agentTower.chat.newConversationFromPage', { where: 'sidebar' }), 'codex', 'an empty sidebar: as New Conversation');
});

test('the Ctrl+N and Cmd+N bindings hold with a chat tab in front or where the chat sidebar has focus, Ctrl+Shift+Esc anywhere unless the Claude Code panel was in front last, and the command stays out of the Command Palette', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const all = pkg.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.newConversationFromPage');
  const keys = all.filter((k) => k.key === 'ctrl+n');
  /* The sidebar's last: of two that hold, VS Code takes the later, and the sidebar's holds only while its page took the
     focus last. */
  assert.deepStrictEqual(keys.map((k) => [k.key, k.mac, k.args && k.args.where]), [['ctrl+n', 'cmd+n', 'tab'], ['ctrl+n', 'cmd+n', 'sidebar']]);
  const esc = all.filter((k) => k.key !== 'ctrl+n');
  assert.deepStrictEqual(esc.map((k) => [k.key, k.mac, k.linux, k.win, k.args && k.args.where]), [['cmd+shift+escape', 'cmd+shift+escape', 'ctrl+shift+escape', 'shift+alt+y', 'tab']]);
  assert.match(esc[0].when, /^isWorkspaceTrusted && \(activeCustomEditorId == 'agentTower\.chat\.chat' \|\| !agentTower\.chat\.otherChatLast\)$/);
  /* As Claude Code's for its panel in a tab: wherever the keyboard is, the Output's editor included. */
  assert.match(keys[0].when, /activeCustomEditorId == 'agentTower\.chat\.chat' && /);
  assert.doesNotMatch(keys[0].when, /sideBarFocus|panelFocus|auxiliaryBarFocus|editorTextFocus|editorFocus/);
  /* As Claude Code's own: while the view is on the screen and neither an editor nor the panel has the focus. */
  assert.match(keys[1].when, /^isWorkspaceTrusted && agentTower\.chat\.sideBarActive && agentTower\.chat\.sidebarAhead && !editorFocus && !panelFocus && /);
  assert.ok(all.every((k) => /^isWorkspaceTrusted && /.test(k.when)));
  assert.ok(pkg.contributes.menus.commandPalette.some((m) => m.command === 'agentTower.chat.newConversationFromPage' && m.when === 'false'));
});

/* VS Code ranks an extension's key binding by its place in that extension's own list, the later the higher
   (KeybindingWeight.ExternalExtension plus the place), and of two bindings of a key whose conditions hold it takes the
   higher. Claude Code's own extension binds Ctrl+Shift+Esc (Cmd+Shift+Esc, Shift+Alt+Y) 7th and 8th in its list
   (2.1.353), on no condition but its terminal setting: a place up to 8 here leaves the key to it in an Agent Tower chat
   tab too, where it opens a Claude Code tab instead of a conversation of Agent Tower's. */
const OFFICIAL_NEW_TAB_LAST = 8;
test('the Ctrl+Shift+Esc bindings come after Claude Code\'s own, so that with that extension installed the key belongs to Agent Tower in a chat tab, or when Agent Tower\'s chat was used last', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
  const at = pkg.contributes.keybindings.map((k, i) => (k.key === 'cmd+shift+escape' ? i + 1 : 0)).filter(Boolean);
  assert.strictEqual(at.length, 2, 'the chat tab\'s binding and the terminal\'s');
  assert.ok(at.every((n) => n > OFFICIAL_NEW_TAB_LAST), `places ${at.join(' and ')} in package.json's keybindings; Claude Code's own are up to ${OFFICIAL_NEW_TAB_LAST}`);
});
