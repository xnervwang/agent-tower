// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Plus sources (docs/protocol.md) for the Claude Code and Codex conversations these chat pages run, registered
 * as 'claude-code' and 'codex' when no extension of that agent registers one itself (Claude Code Plus, Codex Plus).
 * Until it is written it registers nothing.
 *
 * registerAll(deps) returns { dispose }. deps:
 *   vscode, core            VS Code's API and Agent Plus's agentPlus interface (registerSource and the rest)
 *   backend                 src/host/backend.js: listSessions() (rows carry `engine`), onDidChangeSessions(fn),
 *                           engineOf(id), renameSession(id, title), deleteSession(id), canRename(id), engines()
 *   manager                 src/host/session-manager.js: has(id), snapshot(id), list()
 *   open(id)                Promise<boolean>: opens the conversation in a chat tab of this window
 *   create(engine)          Promise of the new conversation's id, or ''
 *   isChatTab(tab), sessionOfUri(uri)   src/host/agentplus-source.js
 *   folders()               the window's folders as paths
 *   installed(extensionId)  whether that extension is installed
 *   log(line)
 */

function registerAll() {
  return { dispose() {} };
}

module.exports = { registerAll };
