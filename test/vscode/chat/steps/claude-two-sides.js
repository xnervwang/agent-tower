// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An edit's row side by side in a box 1200 pixels wide or more and in one column in a narrower one, as the chat's group
   is made narrower and wider, in a dark and a light theme, on the stand-in claude program (lib/claude-two-sides.js). */
module.exports = {
  order: 2050,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-two-sides').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
