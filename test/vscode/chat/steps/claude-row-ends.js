// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How a Claude Code page ends the row of a call that the user's answer did not end, and what the row's box says,
   worded as the panel words them from what the program says of the call (Stopped, Killed · exit 137, Tests failed,
   No matches found, Not run, Blocked with the refuser's sentence), both while the conversation runs and when its tab
   is opened again from the transcript, on the stand-in claude program (lib/claude-row-ends.js). */
module.exports = {
  order: 5070,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-ends').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
