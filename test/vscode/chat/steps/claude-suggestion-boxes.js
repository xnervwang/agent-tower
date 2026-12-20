// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's prompt suggestion only in the idle message box, not in a request card's box for what to do instead
   nor in a question card's Other box, on the stand-in claude program (lib/claude-suggestion-boxes.js). */
module.exports = {
  order: 2040,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-suggestion-boxes').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
