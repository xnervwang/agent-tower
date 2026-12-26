// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A supervisor's supervise_open in a new worktree, from its own request through Agent Tower's relay and the checks that
   confirm it, to the worktree made and registered as the new conversation's (lib/supervisor-open-worktree.js). */
module.exports = {
  order: 372,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, until, sleep, frameWith, p }) => require('../lib/supervisor-open-worktree').run({ page, call, ext, check, until, sleep, frameWith, folder: p.folder, home: p.agentHome }),
};
