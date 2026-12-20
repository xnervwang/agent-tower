// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code turn stopped by refusing an MCP call with arguments: the MCP row's Declined drawn clear of the
   row's name, the Interrupted row and the next message, with what each width draws logged as a note
   (lib/claude-mcp-stopped.js). */
module.exports = {
  order: 6350,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-mcp-stopped').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
