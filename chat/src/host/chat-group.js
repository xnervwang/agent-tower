// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor group a conversation opens in.
 *
 * chatColumn(): one that already holds chat tabs, else the first group, the main editor area. The active group alone
 * does not decide, since that is often a split to the right, and no new split is opened.
 *
 * placeChat() (agentTower.chat.lockEditorGroups, agentTower.chat.openSessionsInActiveGroup): a conversation picked in a
 * list with openSessionsInActiveGroup on goes into a group that already holds chat tabs, as Claude Code's panel opens a
 * session where its tabs are, and only with no such group into the active one. Otherwise, with lockEditorGroups on, it goes into a
 * group that holds chat tabs alone, else into a group that holds chat tabs among other tabs, else into the window's only
 * group when that one is empty, else into a new group beside the active one, as Claude Code's panel picks a group for a
 * session. The group of chat tabs alone, the empty one and the new one are locked once the tab is in it, so that files
 * open in the others; a group that also holds other tabs is not locked. With lockEditorGroups off, chatColumn() decides
 * and nothing is locked. Returns { viewColumn, lock }.
 */
function groupsOf(vscode, isChatTab) {
  return vscode.window.tabGroups.all.map((g) => {
    const chats = (g.tabs || []).filter((t) => isChatTab(t)).length;
    return { viewColumn: g.viewColumn, isActive: !!g.isActive, chats, other: (g.tabs || []).length - chats };
  });
}

/* A group that holds chat tabs: one of chat tabs alone first, the active one before the others. */
function groupWithChats(groups) {
  const pick = (test) => (groups.find((g) => g.isActive && test(g)) || groups.find(test) || {}).viewColumn;
  return pick((g) => g.chats > 0 && g.other === 0) || pick((g) => g.chats > 0);
}

function chatColumn(vscode, isChatTab) {
  const groups = groupsOf(vscode, isChatTab);
  const found = groupWithChats(groups);
  if (found) return found;
  const columns = groups.map((g) => g.viewColumn).filter((c) => typeof c === 'number');
  return columns.length ? Math.min(...columns) : vscode.ViewColumn.One;
}

function placeChat(vscode, isChatTab, { lock = true, fromList = false, inActiveGroup = false } = {}) {
  if (fromList && inActiveGroup) {
    const found = groupWithChats(groupsOf(vscode, isChatTab));
    if (found) return { viewColumn: found, lock: false };
    const active = vscode.window.tabGroups.activeTabGroup;
    if (active && typeof active.viewColumn === 'number') return { viewColumn: active.viewColumn, lock: false };
  }
  if (!lock) return { viewColumn: chatColumn(vscode, isChatTab), lock: false };
  const groups = groupsOf(vscode, isChatTab);
  const pick = (test) => (groups.find((g) => g.isActive && test(g)) || groups.find(test) || {}).viewColumn;
  const own = pick((g) => g.chats > 0 && g.other === 0);
  if (own) return { viewColumn: own, lock: true };
  const shared = pick((g) => g.chats > 0);
  if (shared) return { viewColumn: shared, lock: false };
  if (groups.length === 1 && groups[0].chats === 0 && groups[0].other === 0 && typeof groups[0].viewColumn === 'number') {
    return { viewColumn: groups[0].viewColumn, lock: true };
  }
  return { viewColumn: vscode.ViewColumn.Beside, lock: true };
}

/*
 * lockChatGroup(): run once vscode.openWith has put a new chat tab where placeChat() said, which is a group of chat tabs
 * alone, an empty group or a new one, and which is then the window's active group; VS Code's Lock Group locks that
 * group. The window's tabs reach the extension after the tab opened, at times only after vscode.openWith has resolved:
 * while none of them is the new tab (`isTabOf`), the group placeChat() picked is locked as it is. Once they show the tab,
 * the group is locked only when it is the active one and holds chat tabs alone. Resolves whether it locked.
 */
async function lockChatGroup(vscode, isChatTab, isTabOf, { log } = {}) {
  const groups = vscode.window.tabGroups.all || [];
  if (groups.some((g) => (g.tabs || []).some((t) => isTabOf(t)))) {
    const g = vscode.window.tabGroups.activeTabGroup;
    const tabs = (g && g.tabs) || [];
    if (!tabs.some((t) => isTabOf(t)) || !tabs.every((t) => isChatTab(t))) return false;
  }
  try { await vscode.commands.executeCommand('workbench.action.lockEditorGroup'); return true; } catch (e) {
    if (typeof log === 'function') log(`locking the chat's editor group: ${(e && e.message) || e}`);
    return false;
  }
}

/*
 * primaryColumn(): the group Open in Primary Editor opens a conversation in, as the Claude Code panel's does: one that
 * holds chat tabs alone, else the active group; no group is added and none is locked.
 */
function primaryColumn(vscode, isChatTab) {
  const groups = groupsOf(vscode, isChatTab);
  const own = (groups.find((g) => g.isActive && g.chats > 0 && g.other === 0) || groups.find((g) => g.chats > 0 && g.other === 0) || {}).viewColumn;
  if (own) return own;
  const active = vscode.window.tabGroups.activeTabGroup;
  return active && typeof active.viewColumn === 'number' ? active.viewColumn : vscode.ViewColumn.Active;
}

module.exports = { chatColumn, placeChat, lockChatGroup, primaryColumn };
