// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * hook(name) for a check that runs a piece of chat.js's page on its own, as the page has it: the function the page part
 * of the page's look makes from the names the check gives the piece (`names`, read when a hook is first asked for, so
 * they may be filled in after this is made). On a page in Codex's look the part is media/codex-chat.js's; on a page in
 * the panel look (a Claude Code or an OpenCode page) media/claude-chat.js's, whose hooks for a Claude Code page alone
 * it gives with names.AGENT 'Claude Code', and which reads its modules from names.window (none if it is left out).
 * Null for a name the part has no function for.
 */
const CodexChat = require('../../media/codex-chat.js');
const ClaudeChat = require('../../media/claude-chat.js');

function pageHook(names) {
  let part = null;
  return (name) => {
    const look = names.LOOK || (names.AGENT === 'Codex' ? 'codex' : 'panel');
    if (!part) {
      part = look === 'codex' ? CodexChat.create({ P: require('../../media/chat.js'), ...names, LOOK: look })
        : ClaudeChat.create({ P: require('../../media/chat.js'), window: {}, ...names, LOOK: look });
    }
    return typeof part[name] === 'function' ? part[name] : null;
  };
}

module.exports = { pageHook };
