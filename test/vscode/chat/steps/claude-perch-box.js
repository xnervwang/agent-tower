// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The figure the Claude Code panel's new look draws on the message box of a Claude Code conversation that has no
   messages yet (lib/claude-perch-box.js). */
module.exports = {
  order: 6330,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-perch-box').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
