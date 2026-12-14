// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folder a new conversation starts in: the window's first folder on disk. With none, an OpenCode or Claude Code
 * conversation starts in the home folder, and a Codex one is given no folder ('') rather than the home folder, so that
 * the Codex engine can tell that none is open and refuse as Codex's own page refuses to send then ("Please open a
 * folder or workspace to continue"; src/engines/codex/index.js createSession).
 *
 *   newFolder(engine, folders, home)   folders: vscode.workspace.workspaceFolders, or undefined
 */
/* The one button of the dialog that says so, as Codex's own page has it: OK, which also closes it, so that VS Code adds
   no Cancel beside it. */
const NO_FOLDER_OK = Object.freeze({ title: 'OK', isCloseAffordance: true });

function newFolder(engine, folders, home) {
  const f = Array.isArray(folders) ? folders : [];
  if (f.length && f[0] && f[0].uri && f[0].uri.scheme === 'file') return f[0].uri.fsPath;
  return engine === 'codex' ? '' : home;
}

module.exports = { newFolder, NO_FOLDER_OK };
