// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Each agent's page in its font at the Claude Code panel's measured width, and VS Code's chat fonts set while it is
   open (lib/page-font.js); the readings are kept in the run's results. */
module.exports = {
  order: 1890,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/page-font').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
