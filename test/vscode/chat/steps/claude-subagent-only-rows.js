// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A subagent picked in the subagent filter with Focus view on shows its rows alone, no line of the main
   conversation's calls, on the stand-in claude program (lib/claude-subagent-only-rows.js). */
module.exports = {
  order: 4820,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-subagent-only-rows').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
