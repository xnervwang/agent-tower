// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For the stand-in editor areas of the diff tests: a call of _workbench.diff, the command vscode.diff runs, which a
 * Claude Code request's diff that opens by itself goes through where its group has to become the active one
 * (src/host/claude-request-diff.js), read as the vscode.diff call it stands for. Its options are vscode.diff's
 * ({ viewColumn, preview, override, background, preserveFocus }) and `activates`, whether the group it opens in becomes
 * the active one with the focus kept where it is (VS Code's EditorActivation ACTIVATE).
 */
const RD = require('../../src/host/claude-request-diff.js');

/* Command arguments `args` as those of vscode.diff: as they are for any other command. */
function asDiff(args) {
  if (!Array.isArray(args) || args[0] !== '_workbench.diff') return args;
  const [, left, right, title, [column, o = {}] = []] = args;
  const viewColumn = !Number.isInteger(column) || column === -1 ? undefined : column >= 0 ? column + 1 : column;
  return ['vscode.diff', left, right, title, {
    ...(viewColumn !== undefined ? { viewColumn } : {}),
    ...(typeof o.pinned === 'boolean' ? { preview: !o.pinned } : {}),
    ...(o.override === 'default' ? { override: true } : {}),
    ...(o.inactive ? { background: true } : {}),
    preserveFocus: !!o.preserveFocus,
    activates: o.activation === RD.ACTIVATE,
  }];
}

module.exports = { asDiff };
