// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How big an edit's or a write's lines are by the width of the row's box, wide and narrow, a declined one smaller
   when wide, on the stand-in claude program (lib/claude-diff-size.js). */
module.exports = {
  order: 2070,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-size').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
