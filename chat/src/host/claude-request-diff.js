// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code request's diff that opens by itself (chat-panel.js openDiff()) leaves the focus where it is, as
 * Claude Code's panel opens it, so that what is typed while the card waits still goes into the message box.
 *
 * VS Code draws editor actions, the diff's Accept and Reject among them, in the active editor group alone, and
 * vscode.diff with the focus kept leaves the group the diff opens in as it was. Where that group has to become the
 * active one (`activate`: opening in front in another group than the conversation's), openActive() opens the diff
 * through the command vscode.diff runs, _workbench.diff, which also takes whether its group becomes the active one,
 * as that panel does: the group becomes the active one and the focus stays in the conversation. _workbench.diff is
 * none of VS Code's published commands; should it fail, the diff opens through vscode.diff, and openActive() gives
 * false: its caller then moves the focus to the diff's group, as before, so that its title bar has the answers still.
 */

/* VS Code's EditorActivation: ACTIVATE makes the group the active one, PRESERVE leaves the active group as it was. */
const ACTIVATE = 1;
const PRESERVE = 3;

/* The editor group column _workbench.diff takes for vscode.diff's `viewColumn`: one less for a numbered column, -1
   for the active group and -2 for beside as they are; the active group when there is none. */
function groupColumn(viewColumn) {
  if (!Number.isInteger(viewColumn)) return -1;
  return viewColumn > 0 ? viewColumn - 1 : viewColumn;
}

/* The arguments _workbench.diff takes after the two sides and the title, for vscode.diff's options `opts`
   ({ preview, override, background, viewColumn }), the focus kept and the group made the active one or not. */
function workbenchArgs(opts, activate) {
  const o = opts || {};
  return [groupColumn(o.viewColumn), {
    ...(typeof o.preview === 'boolean' ? { pinned: !o.preview } : {}),
    ...(o.override === true ? { override: 'default' } : {}),
    preserveFocus: true,
    inactive: !!o.background,
    activation: activate ? ACTIVATE : PRESERVE,
  }];
}

/* Opens the diff of `left` and `right` named `title`, with vscode.diff's options `opts`, its group made the active
   one and the focus kept: true once _workbench.diff opened it, false once vscode.diff did instead. */
async function openActive(vscode, left, right, title, opts) {
  const { commands } = vscode;
  try {
    await commands.executeCommand('_workbench.diff', left, right, title, workbenchArgs(opts, true));
    return true;
  } catch (_) {
    await commands.executeCommand('vscode.diff', left, right, title, { ...opts, preserveFocus: true });
    return false;
  }
}

/*
 * VS Code may give the conversation's group the active place back a moment after the diff's group took it, as the
 * conversation's web view takes again the focus VS Code gave it just before (a command that focused that group, a
 * reveal of the conversation): the diff's title bar then shows the conversation's actions. reactivate() makes the
 * diff's group the active one again, the focus kept where it is, as Claude Code's panel does once a bar of its diff is
 * pressed: an editor opened with the focus kept in a group that is not the active one makes that group the active one.
 * `tab` is the diff's tab, `left` and `right` its sides.
 */
function reactivate(vscode, tab, left, right) {
  if (!tab || !tab.group || !Number.isInteger(tab.group.viewColumn) || tab.group.viewColumn < 1) return Promise.resolve(false);
  return Promise.resolve(vscode.commands.executeCommand('vscode.diff', left, right, tab.label,
    { preview: false, override: true, preserveFocus: true, viewColumn: tab.group.viewColumn })).then(() => true, () => false);
}

module.exports = { ACTIVATE, PRESERVE, groupColumn, workbenchArgs, openActive, reactivate };
