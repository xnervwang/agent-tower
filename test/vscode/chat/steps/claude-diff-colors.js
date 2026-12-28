// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The fills of a change's lines, its marks and a call row's counts in the panel's green and red, on a request card, in a
   row and not applied, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-diff-colors.js). */
module.exports = {
  order: 2080,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-colors').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
