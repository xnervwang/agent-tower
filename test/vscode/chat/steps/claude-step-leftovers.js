// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* What one step can leave to the next: a message the page shows before the program has read it, which a check of
   what the program read waits for, and a file left open beside the chat, which goes with the next message unless
   its tabs are closed, found by a path whose drive letter can differ in case from the tab's, on the stand-in claude
   program (lib/claude-step-leftovers.js). */
module.exports = {
  order: 3320,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-step-leftovers').run({ page, call, check, shot, until, folder: p.folder, root }),
};
