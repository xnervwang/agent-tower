// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex request card's added and removed lines, filled as on the other pages, and its long line cut with its
   words (lib/cx-cx101shared8.js). */
module.exports = {
  order: 6260,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101shared8').run({ page, call, check, shot, until, sleep, frameWith }),
};
