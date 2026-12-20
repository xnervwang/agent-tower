// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A message a UserPromptSubmit hook blocked, in three lines in the Claude Code panel's inks and warning colour, in a
   dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-hook-blocked.js). */
module.exports = {
  order: 4750,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-hook-blocked').run({ page, call, check, shot, until, folder: p.folder, root }),
};
