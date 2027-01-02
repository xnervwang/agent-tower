// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for agentTower.chat.enableNewConversationShortcut, as the Claude Code panel's claudeCode.enableNewConversationShortcut:
 * the two Ctrl+N (Cmd+N) bindings of a chat tab and the chat sidebar hold only while it is on; off by default, as on the
 * Claude Code panel, so that Ctrl+N stays VS Code's New File until the user turns it on, and the setting is in the
 * handbook with that default. With a chat tab in front, Ctrl+N starts the tab's agent's conversation wherever the
 * keyboard is, the Explorer and the bottom panel's Output too, as Claude Code's binding for its panel in a tab does
 * (activeWebviewPanelId == 'claudeVSCodePanel', which looks at no focus); the sidebar's binding, after it, still has
 * the key while the sidebar's page is the one in front.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const SETTINGS_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'settings.md'), 'utf8');
const CHAT_DOC = fs.readFileSync(path.join(ROOT, '..', 'docs', 'chat.md'), 'utf8');

test('the setting is a boolean, off by default as claudeCode.enableNewConversationShortcut is', () => {
  const p = PKG.contributes.configuration.properties['agentTower.chat.enableNewConversationShortcut'];
  assert.deepEqual([p.type, p.default], ['boolean', false]);
  assert.ok(SETTINGS_DOC.includes('| `agentTower.chat.enableNewConversationShortcut` | `false` |'));
  assert.ok(CHAT_DOC.includes('| `agentTower.chat.enableNewConversationShortcut` | `false` |'));
});

test('both Ctrl+N bindings of the chat pages hold only while it is on', () => {
  const keys = PKG.contributes.keybindings.filter((k) => k.command === 'agentTower.chat.newConversationFromPage' && k.key === 'ctrl+n');
  assert.equal(keys.length, 2);
  for (const k of keys) assert.match(k.when, / && config\.agentTower\.chat\.enableNewConversationShortcut\b/, k.args.where);
});

/*
 * A key binding's condition as VS Code reads it: ! before a key, == and != against a quoted value, && before ||, and
 * parentheses. `ctx` holds the context keys that are set.
 */
function when(text, ctx) {
  const tokens = text.match(/\(|\)|&&|\|\||!=|==|!|'[^']*'|[\w.]+/g);
  let at = 0;
  const peek = () => tokens[at];
  const take = (t) => { assert.equal(tokens[at], t, `${t} at ${at} of ${text}`); at += 1; };
  const primary = () => {
    if (peek() === '(') { take('('); const v = or(); take(')'); return v; }
    const key = tokens[at++];
    if (peek() === '==' || peek() === '!=') {
      const op = tokens[at++];
      const raw = tokens[at++];
      const value = raw.startsWith("'") ? raw.slice(1, -1) : raw;
      return op === '==' ? ctx[key] === value : ctx[key] !== value;
    }
    return !!ctx[key];
  };
  const unary = () => { if (peek() === '!') { take('!'); return !unary(); } return primary(); };
  const and = () => { let v = unary(); while (peek() === '&&') { take('&&'); v = unary() && v; } return v; };
  const or = () => { let v = and(); while (peek() === '||') { take('||'); v = and() || v; } return v; };
  const v = or();
  assert.equal(at, tokens.length, `the whole of ${text} is read`);
  return v;
}

test('with a chat tab in front, Ctrl+N starts a conversation in a tab with the keyboard in the Explorer, the bottom panel or the secondary side bar, as Claude Code\'s does', () => {
  const keys = PKG.contributes.keybindings.filter((k) => k.key === 'ctrl+n' && /^agentTower\./.test(k.command));
  /* VS Code runs the last of the bindings for a key whose condition holds. */
  const runs = (ctx) => {
    const all = { isWorkspaceTrusted: true, 'config.agentTower.chat.enableNewConversationShortcut': true, ...ctx };
    const k = keys.filter((x) => when(x.when, all)).pop();
    return k ? `${k.command}${k.args && k.args.where ? ` ${k.args.where}` : ''}` : 'VS Code';
  };
  const TAB = 'agentTower.chat.newConversationFromPage tab';
  const SIDEBAR = 'agentTower.chat.newConversationFromPage sidebar';
  const chatTab = { activeCustomEditorId: 'agentTower.chat.chat' };
  assert.equal(runs(chatTab), TAB, 'the keyboard in the tab\'s page');
  assert.equal(runs({ ...chatTab, sideBarFocus: true, focusedView: 'workbench.explorer.fileView' }), TAB, 'the keyboard in the Explorer');
  assert.equal(runs({ ...chatTab, panelFocus: true, editorTextFocus: true, editorFocus: true, focusedView: 'workbench.panel.output' }), TAB,
    'the keyboard in the bottom panel\'s Output, whose text is an editor of its own');
  assert.equal(runs({ ...chatTab, auxiliaryBarFocus: true, focusedView: 'workbench.view.extension.other' }), TAB, 'the keyboard in another view of the secondary side bar');
  assert.equal(runs({ ...chatTab, sideBarFocus: true, 'agentTower.chat.sideBarActive': true, 'agentTower.chat.sidebarAhead': true }), SIDEBAR,
    'the keyboard in the chat sidebar\'s page: the sidebar\'s binding, after the tab\'s, has it');
  assert.equal(runs({ ...chatTab, auxiliaryBarFocus: true, 'agentTower.chat.sideBarActive': true, 'agentTower.chat.sidebarAhead': true }), SIDEBAR,
    'and the same with the chat sidebar in the secondary side bar');
  assert.equal(runs({ ...chatTab, auxiliaryBarFocus: true, 'agentTower.chat.sideBarActive': true, 'agentTower.chat.sidebarAhead': true, 'agentTower.chat.sidebarCodex': true }),
    'agentTower.chat.newCodexConversationInSidebar',
    'the chat sidebar\'s page in front showing a Codex conversation starts a new Codex one there, not one of the tab\'s agent, as Codex\'s own New Chat key does');
  assert.equal(runs({ auxiliaryBarFocus: true, 'agentTower.chat.sideBarActive': true, 'agentTower.chat.sidebarAhead': true, 'agentTower.chat.sidebarCodex': true,
    'config.agentTower.chat.enableNewConversationShortcut': false }), 'agentTower.chat.newCodexConversationInSidebar',
    'also with the setting off, as in a Codex tab\'s message box');
  assert.equal(runs({ auxiliaryBarFocus: true, 'agentTower.chat.sideBarActive': true, 'agentTower.chat.sidebarAhead': true, 'agentTower.chat.sidebarCodex': true,
    isWorkspaceTrusted: false }), 'VS Code', 'but not in Restricted Mode');
  assert.equal(runs({ editorFocus: true, editorTextFocus: true, 'agentTower.chat.sideBarActive': true, 'agentTower.chat.sidebarCodex': true }), 'VS Code',
    'nor with a file editor in front');
  assert.equal(runs({ ...chatTab, sideBarFocus: true, 'agentTower.chat.codexTabInFront': true }), 'VS Code', 'a Codex tab in front, with the keyboard in the Explorer, keeps New File');
  assert.equal(runs({ ...chatTab, 'agentTower.chat.codexTabInFront': true, 'agentTower.chat.codexComposerFocus': true }), 'agentTower.chat.newCodexConversationInSidebar',
    'a Codex tab\'s message box keeps its own binding');
  assert.equal(runs({ ...chatTab, sideBarFocus: true, 'config.agentTower.chat.enableNewConversationShortcut': false }), 'VS Code', 'the setting off keeps New File');
  assert.equal(runs({ ...chatTab, sideBarFocus: true, isWorkspaceTrusted: false }), 'VS Code', 'Restricted Mode keeps New File');
  assert.equal(runs({ activeCustomEditorId: 'other.editor', sideBarFocus: true }), 'VS Code', 'another editor in front keeps New File');
  assert.equal(runs({ activeEditor: 'workbench.editors.files.textFileEditor', editorTextFocus: true, editorFocus: true }), 'VS Code', 'a text editor in front with the keyboard keeps New File');
  assert.ok(CHAT_DOC.includes('With a chat tab in front, Ctrl+N opens a new tab, also while the keyboard is in the Explorer or the bottom panel, as in Claude Code\'s panel;'), 'the handbook says so');
});
