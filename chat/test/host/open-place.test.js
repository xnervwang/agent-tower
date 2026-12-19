// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for Open in New Window and Open in Primary Editor, as the Claude Code panel's commands of those names: a new
 * conversation's tab moved to a window of its own, its group locked there as agentTower.chat.lockEditorGroups says; or
 * put in a group of chat tabs, else the active group, with no group added and none locked.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { primaryColumn } = require('../../src/host/chat-group');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

const chat = { kind: 'chat' };
const file = { kind: 'file' };
const isChat = (t) => t.kind === 'chat';
const vscodeWith = (groups) => ({
  ViewColumn: { Active: -1, Beside: -2, One: 1 },
  window: { tabGroups: { all: groups, activeTabGroup: groups.find((g) => g.isActive) || null } },
});

test('Open in Primary Editor goes into a group of chat tabs alone, the active one first, else the active group', () => {
  assert.equal(primaryColumn(vscodeWith([{ viewColumn: 1, isActive: false, tabs: [file] }, { viewColumn: 2, isActive: true, tabs: [file] }]), isChat), 2, 'the active group');
  assert.equal(primaryColumn(vscodeWith([{ viewColumn: 1, isActive: true, tabs: [file] }, { viewColumn: 3, isActive: false, tabs: [chat, chat] }]), isChat), 3, 'a group of chat tabs');
  assert.equal(primaryColumn(vscodeWith([{ viewColumn: 1, isActive: false, tabs: [chat] }, { viewColumn: 2, isActive: true, tabs: [chat] }]), isChat), 2, 'the active one of two');
  assert.equal(primaryColumn(vscodeWith([{ viewColumn: 1, isActive: true, tabs: [chat, file] }]), isChat), 1, 'a mixed group is no chat group');
  assert.equal(primaryColumn(vscodeWith([]), isChat), -1, 'no group: the active column');
});

test('both are commands of the Command Palette, once the workspace is trusted, that start a conversation there', () => {
  const c = PKG.contributes;
  for (const [id, title] of [['newConversationInNewWindow', 'Open in New Window'], ['newConversationInPrimaryEditor', 'Open in Primary Editor']]) {
    const cmd = c.commands.find((x) => x.command === `agentTower.chat.${id}`);
    assert.deepEqual([cmd.title, cmd.category], [title, 'Agent Tower']);
    assert.ok(c.menus.commandPalette.some((m) => m.command === `agentTower.chat.${id}` && m.when === 'isWorkspaceTrusted'));
  }
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.newConversationInNewWindow`, \(\) => newConversationId\(\{ where: 'window', waits: true, user: true \}\)\.then\(\(id\) => !!id\)\)/);
  assert.match(INDEX, /registerCommand\(`\$\{brand\.prefix\}\.newConversationInPrimaryEditor`, \(\) => newConversationId\(\{ where: 'primary', waits: true, user: true \}\)\.then\(\(id\) => !!id\)\)/);
});

test('the tab opens in its place, its conversation is opened before the tab moves, and a new window takes the tab with its group locked as the setting says', () => {
  assert.match(INDEX, /if \(!tab && \(where === 'primary' \|\| where === 'window'\)\) \{\n\s*await vscode\.commands\.executeCommand\('vscode\.openWith', ap\.uriOf\(id, titleOf\(id\)\), ap\.VIEW_TYPE,\n\s*\{ preview: false, viewColumn: where === 'primary' \? primaryColumn\(vscode, ap\.isChatTab\) : vscode\.ViewColumn\.Active \}\);\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*await editor\.settled\(id\);\n\s*if \(where === 'window'\) \{\n\s*await vscode\.commands\.executeCommand\('workbench\.action\.moveEditorToNewWindow'\);\n\s*if \(cfg\.get\('lockEditorGroups', true\) !== false\) await lockChatGroup\(id\);\n\s*\}\n\s*editor\.reopen\(id\);\n\s*return true;/);
});
