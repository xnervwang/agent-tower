// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A new Claude Code conversation's context ring named 0% used, the box over it with only what is left and what a
   click does, placed and drawn as the panel's new look draws its own, and the ring's hover in a dark and a high
   contrast theme, on the stand-in claude program (lib/claude-ring-empty.js). */
module.exports = {
  order: 4480,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ring-empty').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
