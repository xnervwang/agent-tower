// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How an edit's or a write's call ended and the caret after it as one button that folds the row's change, "Declined,
   diff", in a dark, a light and both high contrast themes, on the stand-in claude program (lib/claude-ended-fold.js). */
module.exports = {
  order: 3300,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ended-fold').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
