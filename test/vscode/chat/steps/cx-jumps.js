// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex page whose parts neither move and come back within a moment nor move while nothing on it changed, through
   a turn, its cards, a sub-agent, a goal, the model popup, attachments, typing, widths, the side bar, the theme and
   the conversations it opens, on the stand-in app-server (lib/cx-jumps.js, lib/jump-watch.js). */
module.exports = {
  order: 6390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-jumps').run({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
