// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The numbers of the lines of the change on Claude Code's request card for a Write of a file that is there, in a
   dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-card-numbers.js). */
module.exports = {
  order: 2230,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-numbers').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
