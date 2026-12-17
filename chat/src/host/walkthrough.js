// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Open Walkthrough, which opens the chat pages' walkthrough (package.json walkthroughs) as Claude Code's
 * Open Walkthrough opens its own: VS Code's Open Walkthrough, in the active group. VS Code puts no editor in a locked
 * group, so in front of the chat tabs' group, which is locked (agentTower.chat.lockEditorGroups), the walkthrough goes
 * into another group, a new one beside it when there is none, and both stay on the screen as Claude Code's do. No group
 * is maximized or resized: the conversation the walkthrough was opened from stays in sight beside it.
 */
async function openWalkthrough(vscode, id) {
  await vscode.commands.executeCommand('workbench.action.openWalkthrough', id, false);
}

module.exports = { openWalkthrough };
