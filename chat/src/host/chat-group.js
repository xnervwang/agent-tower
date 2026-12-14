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
 * list with openSessionsInActiveGroup on goes into the active group. Otherwise, with lockEditorGroups on, it goes into a
 * group that holds chat tabs alone, else into an empty group, else into a new group beside the active one, and that
 * group is locked once the tab is in it, so that files open in the others. With lockEditorGroups off, chatColumn()
 * decides and nothing is locked. Returns { viewColumn, lock }.
 */
function groupsOf(vscode, isChatTab) {
  return vscode.window.tabGroups.all.map((g) => {
    const chats = (g.tabs || []).filter((t) => isChatTab(t)).length;
    return { viewColumn: g.viewColumn, isActive: !!g.isActive, chats, other: (g.tabs || []).length - chats };
  });
}

function chatColumn(vscode, isChatTab) {
  const groups = groupsOf(vscode, isChatTab);
  const pick = (test) => (groups.find((g) => g.isActive && test(g)) || groups.find(test) || {}).viewColumn;
  const found = pick((g) => g.chats > 0 && g.other === 0) || pick((g) => g.chats > 0);
  if (found) return found;
  const columns = groups.map((g) => g.viewColumn).filter((c) => typeof c === 'number');
  return columns.length ? Math.min(...columns) : vscode.ViewColumn.One;
}

function placeChat(vscode, isChatTab, { lock = true, fromList = false, inActiveGroup = false } = {}) {
  if (fromList && inActiveGroup) {
    const active = vscode.window.tabGroups.activeTabGroup;
    if (active && typeof active.viewColumn === 'number') return { viewColumn: active.viewColumn, lock: false };
  }
  if (!lock) return { viewColumn: chatColumn(vscode, isChatTab), lock: false };
  const groups = groupsOf(vscode, isChatTab);
  const pick = (test) => (groups.find((g) => g.isActive && test(g)) || groups.find(test) || {}).viewColumn;
  const own = pick((g) => g.chats > 0 && g.other === 0);
  if (own) return { viewColumn: own, lock: true };
  const empty = pick((g) => g.chats === 0 && g.other === 0);
  if (empty) return { viewColumn: empty, lock: true };
  return { viewColumn: vscode.ViewColumn.Beside, lock: true };
}

/*
 * lockChatGroup(): locks the group a new chat tab went into with VS Code's Lock Group, which acts on the active group,
 * when that group is the active one and holds chat tabs alone. The window's tabs reach the extension after the tab
 * opened, at times only after vscode.openWith has resolved, so it waits, up to `ms`, for them to show a tab that
 * `isTabOf` takes as the new one in the active group; a group that then holds other tabs, or a tab that does not show,
 * is not locked. Resolves whether it locked.
 */
const SHOW_MS = 5000;

function shown(vscode, test, ms) {
  return new Promise((resolve) => {
    let done = false;
    let timer = null;
    const subs = [];
    const finish = (v) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
      resolve(v);
    };
    const look = () => { let v = false; try { v = !!test(); } catch (_) { v = false; } if (v) finish(true); };
    timer = setTimeout(() => finish(false), ms);
    for (const name of ['onDidChangeTabs', 'onDidChangeTabGroups']) {
      if (done) break;
      try { const on = vscode.window.tabGroups[name]; if (typeof on === 'function') subs.push(on(look)); } catch (_) { /* no such event */ }
    }
    if (done) { for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } return; }
    look();
  });
}

async function lockChatGroup(vscode, isChatTab, isTabOf, { ms = SHOW_MS, log } = {}) {
  const active = () => vscode.window.tabGroups.activeTabGroup;
  const there = () => { const g = active(); return !!g && (g.tabs || []).some((t) => isTabOf(t)); };
  if (!(await shown(vscode, there, ms))) return false;
  const tabs = active().tabs || [];
  if (!tabs.every((t) => isChatTab(t))) return false;
  try { await vscode.commands.executeCommand('workbench.action.lockEditorGroup'); return true; } catch (e) {
    if (typeof log === 'function') log(`locking the chat's editor group: ${(e && e.message) || e}`);
    return false;
  }
}

module.exports = { chatColumn, placeChat, lockChatGroup, SHOW_MS };
