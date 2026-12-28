// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The number of a request card's answer level with the answer's first line when its words wrap, as the Claude Code
   panel's new look places it, on a long command's card and an MCP tool's card 393 to 188 pixels wide in a dark and
   a light theme on the stand-in claude program, and on the OpenCode page's card on the fake backend
   (lib/claude-answer-number-top.js). */
module.exports = {
  order: 3130,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-answer-number-top').run({ page, call, check, shot, until, folder: p.folder, root }),
};
