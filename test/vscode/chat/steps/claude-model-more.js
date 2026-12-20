// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model menu for a list with an alias, rows marked overflow and models the account cannot use: their order, the
   More models row and the locked rows, on the stand-in claude program (lib/claude-model-more.js). */
module.exports = {
  order: 2690,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-model-more').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
