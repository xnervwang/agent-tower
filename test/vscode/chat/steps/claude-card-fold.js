// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row of Claude Code's request card that says how many unchanged lines of its change are left out, drawn as a call
   row's is, in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-card-fold.js). */
module.exports = {
  order: 2380,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-fold').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
