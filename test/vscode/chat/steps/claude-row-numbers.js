// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The numbers of the lines of an edit's and a write's row once their requests are answered, in a dark, a light and a
   high contrast theme, on the stand-in claude program (lib/claude-row-numbers.js). */
module.exports = {
  order: 2670,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-numbers').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
