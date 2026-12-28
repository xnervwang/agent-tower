// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room at the right of a long command on Claude Code's command card, as the Claude Code panel keeps it, in a dark,
   a light and a high contrast theme, on the stand-in claude program (lib/claude-command-room.js). */
module.exports = {
  order: 1940,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-room').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
