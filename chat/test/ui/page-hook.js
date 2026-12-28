// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * hook(name) for a check that runs a piece of chat.js's page on its own, as the page has it: the function the page's
 * parts make from the names the check gives the piece (`names`, read when a hook is first asked for, so they may be
 * filled in after this is made), asked in the order chat.js asks them. On a page in Codex's look the part is
 * media/codex-chat.js's; on a page in the panel look (a Claude Code or an OpenCode page) media/claude-chat.js's, whose
 * hooks for a Claude Code page alone it gives with names.AGENT 'Claude Code', and which reads its modules from
 * names.window (none if it is left out); with names.AGENT 'OpenCode' media/opencode-chat.js's first. Null for a name no
 * part has a function for.
 */
const CodexChat = require('../../media/codex-chat.js');
const ClaudeChat = require('../../media/claude-chat.js');
const OpenCodeChat = require('../../media/opencode-chat.js');

function pageHook(names) {
  let parts = null;
  return (name) => {
    const look = names.LOOK || (names.AGENT === 'Codex' ? 'codex' : 'panel');
    if (!parts) {
      const P = require('../../media/chat.js');
      parts = look === 'codex' ? [CodexChat.create({ P, ...names, LOOK: look })]
        : [...(names.AGENT === 'OpenCode' ? [OpenCodeChat.create({ P, window: {}, ...names, LOOK: look })] : []),
          ClaudeChat.create({ P, window: {}, ...names, LOOK: look })];
    }
    const part = parts.find((p) => typeof p[name] === 'function');
    return part ? part[name] : null;
  };
}

module.exports = { pageHook };
