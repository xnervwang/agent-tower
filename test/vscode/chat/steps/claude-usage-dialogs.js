// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Context usage dialog sized as the Claude Code panel's new look sizes it, in a dark and a light theme, on the
   stand-in claude program (lib/claude-usage-dialogs.js). */
module.exports = {
  order: 4580,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-usage-dialogs').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
