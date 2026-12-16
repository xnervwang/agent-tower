// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the chat tab in front is one whose page opens its own Find in session bar for Find in Conversation
 * (media/claude-find.js, which opens it on the 'find' it is posted): a Claude Code or an OpenCode conversation's tab.
 * Ctrl+F (Cmd+F on macOS) with the keyboard outside the page, such as on the tab's title, reaches VS Code and not the
 * page; package.json's key binding then runs Find in Conversation while index.js's context key says this is true, so
 * the bar opens in place of VS Code's find box. A Codex tab's key follows codexTabInFront and codexOwnFind instead.
 */
const ENGINES = Object.freeze(['claude', 'opencode']);

/* Whether `chats`, the open chat pages ({ panel, conversation } each), have a page in a tab, not in the sidebar, for the
   conversation `id` of the tab in front, of an engine in ENGINES. A conversation that names no engine is OpenCode's. */
function findBarTab(id, chats) {
  if (!id || !chats) return false;
  for (const c of chats) {
    const conv = c && c.conversation;
    if (!conv || conv.id !== id || (c.panel && c.panel.inSidebar === true)) continue;
    return ENGINES.includes(conv.engine || 'opencode');
  }
  return false;
}

module.exports = { findBarTab, ENGINES };
