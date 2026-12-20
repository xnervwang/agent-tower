// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row of a Claude Code Edit while its own permission request waits with its card open, its head no button that
   opens nothing, and given back once the card is folded or answered, in a dark and a light theme, on the stand-in
   claude program (lib/claude-row-waits.js). */
module.exports = {
  order: 2920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-waits').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
