// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The unchanged lines an edit's or a write's row shows around its change, one on each side and a count of those left
   out between two changes, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-row-context.js). */
module.exports = {
  order: 2090,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-context').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
