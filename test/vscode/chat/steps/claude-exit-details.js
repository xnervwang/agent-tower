// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Details in the box over a Claude Code page's log once the program stops unexpectedly having written words to its
   error output: open from the start to that output and the exit's sentence, as the Claude Code panel has it
   (lib/claude-exit-details.js). */
module.exports = {
  order: 6030,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-exit-details').run({ page, call, check, shot, until, folder: p.folder, root }),
};
