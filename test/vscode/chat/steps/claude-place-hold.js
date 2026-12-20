// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The height Claude Code's second answer keeps once its menu of places has been opened, as the panel keeps it: on a
   page made wider and with a shorter place picked, on the stand-in claude program (lib/claude-place-hold.js). */
module.exports = {
  order: 2510,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-place-hold').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
