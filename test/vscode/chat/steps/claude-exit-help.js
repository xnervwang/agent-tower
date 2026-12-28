// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box over the log once the claude program quits in a turn: Show logs, then Troubleshooting, the link asking VS Code
   to open Claude Code's troubleshooting page, on the stand-in claude program (lib/claude-exit-help.js). */
module.exports = {
  order: 4010,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-exit-help').run({ page, call, check, shot, until, folder: p.folder, root }),
};
