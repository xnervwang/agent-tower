// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The answers of Claude Code's question card filled as the Claude Code panel's new look fills them: a picked one
   not at all, the one under the pointer and the one just picked until the card goes on to the next question on the
   panel's hover fill, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-ask-picked-fill.js). */
module.exports = {
  order: 3500,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-ask-picked-fill').run({ page, call, check, shot, until, folder: p.folder, root }),
};
