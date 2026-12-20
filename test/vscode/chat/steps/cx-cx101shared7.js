// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex request to change one file, shown with a Claude Code page's file line and change box: the folder and the
   lines added and removed under the question, and the change in the card's well with its lines' left edge
   (lib/cx-cx101shared7.js). */
module.exports = {
  order: 6230,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101shared7').run({ page, call, check, shot, until, sleep, frameWith }),
};
