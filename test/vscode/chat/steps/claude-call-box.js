// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's call boxes with the shell box's edge, 6px under their rows, an MCP call's result in the page's font
   without OUT, Request in 12px, and rows too narrow for their words wrapping them, in a dark, a light and a high
   contrast theme, on the stand-in claude program (lib/claude-call-box.js). */
module.exports = {
  order: 4280,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-call-box').run({ page, call, check, shot, until, folder: p.folder, root }),
};
