// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colour a change's code, numbers and marks are drawn in, each from its own colour, on a request card and on a
   call's row, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-diff-code-fill.js). */
module.exports = {
  order: 2280,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-code-fill').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
