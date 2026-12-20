// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line between the two columns of an edit drawn side by side and the stripes of a cell with no line across from
   it, in a dark, a light and a high contrast theme and in forced colours, on the stand-in claude program
   (lib/claude-diff-sides.js). */
module.exports = {
  order: 2390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-diff-sides').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
