// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An MCP server's form on a Claude Code page, drawn as in the Claude Code panel's new look: the server's words in the
   card's reading ink, and Send and Decline side by side at the card's left. In a dark, a light and a high contrast
   theme, on the stand-in claude program (lib/claude-mcp-form-card.js). */
module.exports = {
  order: 6160,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-mcp-form-card').run({ page, call, check, shot, until, frameWith, folder: p.folder, root }),
};
