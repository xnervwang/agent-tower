// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A started Monitor's line: Show output while the watch runs, opening the agent map on its task, the words opening
   the call's whole text, on the stand-in claude program (lib/claude-monitor-started.js). */
module.exports = {
  order: 5080,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-monitor-started').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
