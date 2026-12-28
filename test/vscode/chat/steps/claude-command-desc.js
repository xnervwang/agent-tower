// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line under a command on Claude Code's command card that says what it does, as the Claude Code panel keeps it
   at least 1.5em high, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-command-desc.js). */
module.exports = {
  order: 2160,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-desc').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
