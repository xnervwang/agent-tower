// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A subagent whose Agent call the user declined counts as declined, not failed: "1 agent failed" when one other
   subagent failed, Declined alone on the declined call's row, while the conversation runs and once its tab is
   opened again from the transcript, on the stand-in claude program (lib/claude-agent-declined.js). */
module.exports = {
  order: 5050,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-agent-declined').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
