// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lines added and removed on Focus view's line for a turn's folded calls in the panel's green and red, in a dark,
   a light and both high contrast themes, on the stand-in claude program (lib/claude-focus-counts.js). */
module.exports = {
  order: 2200,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-focus-counts').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
