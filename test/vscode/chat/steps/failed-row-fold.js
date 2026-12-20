// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A failed command's row on each agent's page, folded and open: Copy command, the arrow and the exit code's pill
   stand apart (lib/failed-row-fold.js). */
module.exports = {
  order: 4180,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/failed-row-fold').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
