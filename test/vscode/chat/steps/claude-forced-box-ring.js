// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The request card's box for other words and Other's box on a question card, with the focus in them and the system's
   colours forced: ringed 2px in the selection colour, on the stand-in claude program (lib/claude-forced-box-ring.js). */
module.exports = {
  order: 3990,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-forced-box-ring').run({ page, call, check, shot, until, folder: p.folder, root }),
};
