// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Closes a tab and tells whether it was in front of its group when VS Code closed it.
 *
 * This extension host sees the tabs as VS Code last told it, so a tab the user brought to the front a moment ago can
 * still read as behind when this extension host asks for it to be closed. VS Code tells this extension host of each
 * change to the tabs in the order it made them, and answers the close only after telling it of every change made
 * before: the changes heard until the tab is gone say whether it was in front then. Once closed, a tab reads as behind,
 * so its state is taken from the changes before the one that closes it.
 *
 * Without vscode.window.tabGroups.onDidChangeTabs, the tab's state as the close is asked for is the answer.
 */

/* VS Code's EditorActivation.PRESERVE: opening an editor leaves the group with the focus as it is. */
const PRESERVE = 3;

async function closeSeeingFront(vscode, tab, preserveFocus) {
  const groups = vscode.window.tabGroups;
  let front = tab.isActive === true;
  let gone = false;
  let sub = null;
  try {
    if (typeof groups.onDidChangeTabs === 'function') {
      sub = groups.onDidChangeTabs((e) => {
        if (gone) return;
        if (e && Array.isArray(e.closed) && e.closed.includes(tab)) { gone = true; return; }
        front = tab.isActive === true;
      });
    }
  } catch (_) { sub = null; }
  try {
    await groups.close(tab, preserveFocus);
  } finally {
    try { if (sub) sub.dispose(); } catch (_) { /* gone */ }
  }
  return front;
}

/* The options that bring a tab already in `group` to its front: with the focus where the group has it, and otherwise
   leaving the focus where it is. */
const frontOptions = (group) => (group && group.isActive === true ? { preserveFocus: false } : { preserveFocus: true, activation: PRESERVE });

module.exports = { closeSeeingFront, frontOptions, PRESERVE };
