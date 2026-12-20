// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A sent slash command's name in the Claude Code panel's command font, and /fork picked from the menu forking at
   once, in a dark and a light theme, on the stand-in claude program (lib/claude-sent-fork.js). */
module.exports = {
  order: 4610,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-sent-fork').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
