// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The words a call's count has before its numbers, as the panel's new look writes them: "3 lines · +1 −2" on a
   Write over a .env file, whose row shows the text written as a whole file, and "Up to +700 −700" on the card and
   the row of an Edit too large to compare in full, in a dark and a light theme, on the stand-in claude program
   (lib/claude-count-lead.js). */
module.exports = {
  order: 2970,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-count-lead').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
