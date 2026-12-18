// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which of the extension's pages has the keyboard. VS Code sets no context key that tells one webview from another
 * while it has the keyboard, neither for a view's page nor for a tab's, so a key bound where none of the extension's
 * other keys is meant (package.json: Cmd+Esc's agentTower.chat.blurInput with { otherChat: true }, while
 * claude-vscode.sideBarActive says Claude Code's panel shows a chat) may come from one of these pages or from that
 * panel. Each chat page (media/chat.js) and the sidebar's home page (chat-sidebar.js) say when they take the keyboard
 * and when they let it go, as their window's focus and blur; with none of them holding it, the key came from elsewhere.
 *
 * createPageKeys() -> { took(page), left(page), holder() }: holder() is the page that took the keyboard last and has
 * not let it go since, or null. A page's blur that arrives after another page took the keyboard changes nothing.
 */
function createPageKeys() {
  let holder = null;
  return {
    took: (page) => { holder = page || null; },
    left: (page) => { if (holder === page) holder = null; },
    holder: () => holder,
  };
}

module.exports = { createPageKeys };
