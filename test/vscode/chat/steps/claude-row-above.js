// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colours of a stretch of an edit's row that begins, after unchanged lines left out, inside a string running over
   several lines, in a dark and a light theme, on the stand-in claude program (lib/claude-row-above.js). */
module.exports = {
  order: 2260,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-above').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
