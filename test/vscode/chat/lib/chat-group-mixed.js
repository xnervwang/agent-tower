// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new chat tab joins the group of chat tabs even once a file is open among them (agentTower.chat.lockEditorGroups on,
 * chat/src/host/chat-group.js placeChat), as Claude Code's panel opens a session in a group that holds its tabs and
 * other tabs: it does not open a new group beside it. The window starts with one empty group, so the first conversation
 * goes into that group, which is locked; a file opened into that group is put among its chat tabs; the second
 * conversation then opens in the same group and the window keeps one group.
 */

/* The window's groups: for each, its column and how many chat tabs and other tabs it holds. */
const GROUPS = `return vscode.window.tabGroups.all.map((g) => {
  const chats = g.tabs.filter((t) => t.input instanceof vscode.TabInputCustom && String(t.input.viewType).endsWith('agentTower.chat.chat')).length;
  return { viewColumn: g.viewColumn, chats, other: g.tabs.length - chats };
});`;

async function run({ call, check, until }) {
  const groups = () => call(GROUPS).catch(() => null);
  const reset = () => call(`await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    await vscode.commands.executeCommand("workbench.action.editorLayoutSingle");
    await vscode.commands.executeCommand("workbench.action.unlockEditorGroup");
    return true;`).catch(() => false);
  await reset();
  try {
    await call('await vscode.commands.executeCommand("agentTower.chat.newConversation"); return true;').catch(() => false);
    const first = await until(async () => { const g = await groups(); return g && g.length === 1 && g[0].chats === 1 ? g : null; }, 20000, 200);
    if (!check(!!first, 'the first new conversation opens in the window\'s only group, which was empty', await groups())) return;
    const file = await call(`const [uri] = await vscode.workspace.findFiles('**/*.{txt,md,json,js}', '**/node_modules/**', 1);
      if (!uri) return '';
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { viewColumn: 1, preview: false });
      return uri.fsPath;`).catch(() => '');
    const mixed = await until(async () => { const g = await groups(); return g && g.length === 1 && g[0].chats === 1 && g[0].other === 1 ? g : null; }, 10000, 200);
    if (!check(!!file && !!mixed, 'a file opened into the group of chat tabs is put among them', { file, groups: await groups() })) return;
    await call('await vscode.commands.executeCommand("agentTower.chat.newConversation"); return true;').catch(() => false);
    const second = await until(async () => { const g = await groups(); return g && g.reduce((n, x) => n + x.chats, 0) === 2 ? g : null; }, 20000, 200);
    check(!!second && second.length === 1 && second[0].chats === 2 && second[0].other === 1,
      'the second new conversation joins that group, with the file still among them, and no group is opened beside it', second || await groups());
  } finally {
    await reset();
  }
}

module.exports = { run };
