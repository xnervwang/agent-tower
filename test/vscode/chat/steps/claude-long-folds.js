// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long command output folded between its first 3 and last 5 lines, and a change's long lines cut to 500
   characters with the words after them counted from the line's own length, as the Claude Code panel's new look
   does, in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-long-folds.js). */
module.exports = {
  order: 4260,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-long-folds').run({ page, call, check, shot, until, folder: p.folder, root }),
};
