// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row of a Claude Code plan call whose title does not fit on one line: on a narrow log the title runs on after
   "Claude's plan" and wraps to the row's start, with "Stayed in plan mode" at the row's right end; on a wide log the
   ended row keeps its title beside the name. In a dark and a light theme, on the stand-in claude program
   (lib/claude-plan-row-wrap.js). */
module.exports = {
  order: 6180,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-plan-row-wrap').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
