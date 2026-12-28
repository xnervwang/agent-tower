// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The tips of the places in the menu of places of Claude Code's request card beside the menu, from the pointer and
   from the keys, wide and narrow, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-place-tip.js). */
module.exports = {
  order: 2520,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-place-tip').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
