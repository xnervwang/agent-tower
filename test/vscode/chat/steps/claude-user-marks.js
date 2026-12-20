// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lists and fenced code of a message you typed on a Claude Code page as the Claude Code panel's new look draws
   them: each list item's mark a dot, the block filled with its language at its top right and its fences taking no
   room, every character kept, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-user-marks.js). */
module.exports = {
  order: 5030,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-user-marks').run({ page, call, check, shot, until, folder: p.folder, root }),
};
