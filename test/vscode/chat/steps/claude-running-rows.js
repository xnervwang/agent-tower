// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A background command's row with its Running pill and "Started in the background"; a one-line subagent call row
   with its current step and its icon, its title being the row's button; and a background task's end kept in the
   column. In Dark 2026, Light 2026 and High Contrast, on the stand-in claude program (lib/claude-running-rows.js). */
module.exports = {
  order: 5370,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-running-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
