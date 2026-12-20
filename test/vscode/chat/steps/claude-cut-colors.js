// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colours of a Claude Code Edit's and Write's long lines cut short on their rows, as the new look colours the
   lines it draws: a line cut off its end in its kinds' colours, one cut off at its start in none, the lines around
   them in colour, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-cut-colors.js). */
module.exports = {
  order: 3750,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-cut-colors').run({ page, call, check, shot, until, folder: p.folder, root }),
};
