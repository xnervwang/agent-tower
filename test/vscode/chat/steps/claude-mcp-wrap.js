// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where an MCP tool's request card wraps its question and its second answer, the card 230, 300 and 393 pixels wide,
   in a dark and a light theme, on the stand-in claude program (lib/claude-mcp-wrap.js). */
module.exports = {
  order: 2220,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-mcp-wrap').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
