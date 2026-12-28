// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For putting a restored chat tab under its title (src/host/restored-front.js, src/host/restored-names.js), which opens
 * the tab under the title behind it and closes it: one such putting at a time, and a close that tells whether the user
 * brought the tab up meanwhile.
 *
 * VS Code puts a tab opened behind right after the tab in front in the order the tabs were last in front, and closing
 * the tab in front puts up the next one in that order: the tab opened behind last. One putting at a time, that is the
 * tab opened for the one closing.
 *
 * This extension host sees the tabs as VS Code last told it, so a tab the user brought up a moment ago can still read
 * as behind when its close is asked for. VS Code tells this extension host of each change in the order it made them,
 * and answers the close only after telling it of every change before. Closing the tab in front, VS Code puts up another
 * and then takes the closed one out, so the closed tab reads as behind right before it goes, whether or not it was in
 * front: the changes heard between the request and the close tell whether it was brought up then.
 */

/* VS Code's EditorActivation.PRESERVE: opening an editor leaves the group with the focus as it is. */
const PRESERVE = 3;

let turn = Promise.resolve();
/* Runs fn() once every one asked for before has ended; resolves or rejects as it does. */
function oneAtATime(fn) {
  const run = turn.then(() => fn());
  turn = run.then(() => {}, () => {});
  return run;
}

/* Closes `tab`, resolving with whether a change heard before it was gone showed it in front. Without
   vscode.window.tabGroups.onDidChangeTabs, false. */
async function closeSeeingShown(vscode, tab, preserveFocus) {
  const groups = vscode.window.tabGroups;
  let shown = false;
  let gone = false;
  let sub = null;
  try {
    if (typeof groups.onDidChangeTabs === 'function') {
      sub = groups.onDidChangeTabs((e) => {
        if (gone) return;
        if (e && Array.isArray(e.closed) && e.closed.includes(tab)) { gone = true; return; }
        if (tab.isActive === true) shown = true;
      });
    }
  } catch (_) { sub = null; }
  try {
    await groups.close(tab, preserveFocus);
  } finally {
    try { if (sub) sub.dispose(); } catch (_) { /* gone */ }
  }
  return shown;
}

/* The options that bring a tab already in `group` to its front: with the focus where the group has it, and otherwise
   leaving the focus where it is. */
const frontOptions = (group) => (group && group.isActive === true ? { preserveFocus: false } : { preserveFocus: true, activation: PRESERVE });

module.exports = { oneAtATime, closeSeeingShown, frontOptions, PRESERVE };
