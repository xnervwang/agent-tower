// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code shell call's box with the edge the Claude Code panel's new look gives it, and the line between its
   command and its output left out under a command of one row, in Dark 2026, Light 2026, both high contrast themes and
   Dark Modern, on the stand-in claude program (lib/claude-shell-box.js). */
module.exports = {
  order: 3740,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-shell-box').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
