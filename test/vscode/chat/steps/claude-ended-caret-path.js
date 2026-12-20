// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line of the caret after a Claude Code Edit's Declined pill and after its count: one open line through (6,4),
   (10,8) and (6,12) of its 16-unit box, drawing the same pixels as a polyline through those points, the panel's
   small icon in the row's quiet ink, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-ended-caret-path.js). */
module.exports = {
  order: 3670,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ended-caret-path').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
