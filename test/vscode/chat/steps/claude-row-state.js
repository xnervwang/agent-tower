// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The words at the end of a call's row, No output and Fetched in the quiet ink and Declined and Stopped in a pill, at
   the panel's secondary size, in a dark, a light and the two high contrast themes, on the stand-in claude program
   (lib/claude-row-state.js). */
module.exports = {
  order: 2410,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-state').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
