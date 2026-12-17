// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editor group a file opened from a Claude Code page opens in, as Claude Code's panel picks one for a file a row
 * or a link of the conversation opens.
 *
 * openColumn(vscode, chat, file, { lock, last }): with the conversation's tab, { viewColumn }, in a group that holds
 * chat tabs alone and agentTower.chat.lockEditorGroups on (`lock`), diff-group.js pickGroup() from that group: of the
 * other groups, the one showing `file` (a Uri), else that of the text editor last in front (`last`), else the leftmost
 * with an editor in front, else the leftmost with a web view or nothing in front; failing those Beside. undefined, the
 * active group, for a conversation in the side bar, in a group that holds other tabs too, or with the setting off.
 */
const diffGroup = require('./diff-group');

function openColumn(vscode, chat, file, { lock = true, last } = {}) {
  if (!chat || !Number.isInteger(chat.viewColumn) || chat.viewColumn <= 0 || !lock) return undefined;
  if (!vscode.window || !vscode.window.tabGroups) return undefined;
  const groups = diffGroup.groupsOf(vscode, file || null);
  const own = groups.find((g) => g.viewColumn === chat.viewColumn);
  if (!own || !own.chatsOnly) return undefined;
  const pick = diffGroup.pickGroup(groups, chat.viewColumn, last);
  if (pick !== diffGroup.BESIDE) return pick;
  return vscode.ViewColumn ? vscode.ViewColumn.Beside : undefined;
}

module.exports = { openColumn };
