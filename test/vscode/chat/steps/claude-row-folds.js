// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row of a Claude Code Edit and of a Write while its request waits with its card folded to its title, opened by
   itself on its change with its count and its arrow, in a dark and a light theme, on the stand-in claude program
   (lib/claude-row-folds.js). */
module.exports = {
  order: 3440,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-folds').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
