// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colours of a stretch of Claude Code's request card for an Edit that begins, after a count of lines left out,
   inside a string running over several lines, coloured from the line above it as a call's row is, in a dark and a
   light theme, on the stand-in claude program (lib/claude-card-above.js). */
module.exports = {
  order: 2530,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-above').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
