// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box over a Claude Code page's log once the program quits with exit code 1 having written words to its error
   output: an ordinary error, its output open, as the Claude Code panel reports it (lib/claude-exit-stderr.js). */
module.exports = {
  order: 5670,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-exit-stderr').run({ page, call, check, shot, until, folder: p.folder, root }),
};
