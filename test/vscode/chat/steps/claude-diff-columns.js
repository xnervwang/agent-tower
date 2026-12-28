// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The number and sign columns of an edit's and a write's lines in their rows, a declined edit's unnumbered lines
   keeping the numbers' room, in a dark and a light theme, on the stand-in claude program (lib/claude-diff-columns.js). */
module.exports = {
  order: 2350,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-columns').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
