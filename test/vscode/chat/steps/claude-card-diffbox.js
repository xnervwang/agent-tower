// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box Claude Code's request card for a file draws its change in: the card's dark well, corners of 8px, a clear 1px
   edge (the contrast border in a high contrast theme), 2px under the folder line and 6px over the answers, its lines 6px
   in, in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-card-diffbox.js). */
module.exports = {
  order: 1970,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-card-diffbox').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
