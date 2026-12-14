// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folder a new conversation starts in: the window's first folder on disk. With none, an OpenCode or Claude Code
 * conversation starts in the home folder, and a Codex one is given no folder ('') rather than the home folder, so that
 * the Codex engine can tell that none is open: it opens the conversation's page as Codex's own does and refuses each
 * message sent from it, in the words Codex's page says then (src/engines/codex/no-folder.js, src/host/send-blocked.js).
 *
 *   newFolder(engine, folders, home)   folders: vscode.workspace.workspaceFolders, or undefined
 */

function newFolder(engine, folders, home) {
  const f = Array.isArray(folders) ? folders : [];
  if (f.length && f[0] && f[0].uri && f[0].uri.scheme === 'file') return f[0].uri.fsPath;
  return engine === 'codex' ? '' : home;
}

module.exports = { newFolder };
