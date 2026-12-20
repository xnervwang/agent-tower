// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * hook(name) for a check that runs a piece of media/chat.js on its own, as chat.js's own hook() asks the parts of a page
 * of `agent`: the part media/claude-chat.js makes on a Claude Code or an OpenCode page, none on a Codex page. `given`
 * holds the names of chat.js's that the part's hooks use (claude-chat.js create), `window` among them for the modules
 * it reads; a name a check leaves out is undefined there.
 */
const claudeChat = require('../../media/claude-chat.js');

function pageHook(agent, given = {}) {
  const part = agent === 'Codex' ? null : claudeChat.create({ AGENT: agent, LOOK: 'panel', window: {}, ...given });
  return (name) => (part && typeof part[name] === 'function' ? part[name] : null);
}

module.exports = { pageHook };
