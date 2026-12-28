// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lines of Claude Code's request card for a file: their code in the theme's colours and what a changed line changed
   marked, in a dark and a light theme and not applied, on the stand-in claude program (lib/claude-card-diff.js). */
module.exports = {
  order: 1800,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-diff').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
