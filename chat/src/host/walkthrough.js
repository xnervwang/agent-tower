// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower: Open Walkthrough, which opens the chat pages' walkthrough (package.json walkthroughs) as Claude Code's
 * Open Walkthrough opens its own: VS Code's Open Walkthrough, in the active group. VS Code puts no editor in a locked
 * group, so in front of the chat tabs' group, which is locked (agentTower.chat.lockEditorGroups), the walkthrough goes
 * into another group, a new one beside it when there is none, and so half the editor area or less. At 950 pixels or less
 * VS Code leaves out the step's picture there. The walkthrough's group then takes the room the others can give, as
 * VS Code's Toggle Editor Group Sizes does and as a double click on its tab does by default
 * (workbench.editor.doubleClickTabToToggleEditorGroupSizes); the others stay on the screen, and closing the walkthrough
 * gives them back their width.
 *
 * The group the walkthrough went into reaches the extension host a moment after VS Code's command ends, at most
 * `waitMs` later; one still in the column that was in front is the group it was opened from, left as it is.
 */
const WAIT_MS = 1000;
const STEP_MS = 25;

const frontColumn = (vscode) => {
  try { const g = vscode.window.tabGroups.activeTabGroup; return g && typeof g.viewColumn === 'number' ? g.viewColumn : 0; } catch (_) { return 0; }
};

async function openWalkthrough(vscode, id, { waitMs = WAIT_MS } = {}) {
  const from = frontColumn(vscode);
  await vscode.commands.executeCommand('workbench.action.openWalkthrough', id, false);
  if (!from) return;
  const end = Date.now() + waitMs;
  let to = frontColumn(vscode);
  while (to === from && Date.now() < end) {
    await new Promise((r) => setTimeout(r, STEP_MS));
    to = frontColumn(vscode);
  }
  if (to && to !== from) await vscode.commands.executeCommand('workbench.action.toggleEditorWidths');
}

module.exports = { openWalkthrough, WAIT_MS };
