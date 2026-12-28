// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keyboard focus ring and the hover fill of a Claude Code and an OpenCode page's buttons, answers, links and mode
   menu rows, in a dark, a light, the two high contrast themes and a theme whose focus colour lets light through, on
   the stand-in claude program (lib/claude-focus-ring.js). */
module.exports = {
  order: 2840,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-focus-ring').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
