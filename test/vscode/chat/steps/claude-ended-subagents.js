// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The agent map of a Claude Code conversation once a subagent its turn waited for has ended: listed while only a command
   left in the background runs, and the pill kept, grey, once nothing runs, on the stand-in claude program
   (lib/claude-ended-subagents.js). */
module.exports = {
  order: 5040,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ended-subagents').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
