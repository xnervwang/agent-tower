// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code turn's duration counted from the time the program recorded its message at, and the MCP tools row of
   the Context usage table, on the stand-in claude program, slow to start (lib/claude-mcp-row-turn-time.js). */
module.exports = {
  order: 4980,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-mcp-row-turn-time').run({ page, call, check, shot, until, folder: p.folder, root }),
};
