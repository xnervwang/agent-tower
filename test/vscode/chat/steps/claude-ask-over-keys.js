// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The keys the message box hands to a Claude Code question's card over it: the next question after one answered over
   the box's unchanged draft, Up and Down in the empty box into its answers or to Submit answer, Esc there cancelling
   it, on the stand-in claude program (lib/claude-ask-over-keys.js). */
module.exports = {
  order: 5020,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-ask-over-keys').run({ page, call, check, shot, until, folder: p.folder, root }),
};
