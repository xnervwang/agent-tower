// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page in plan mode with a plan waiting for review: the stop button in the theme's button colour, the
   mode pill's drawn plan icon, the plan's title wrapped whole, on the stand-in claude program (lib/claude-plan-states.js). */
module.exports = {
  order: 4600,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-plan-states').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
