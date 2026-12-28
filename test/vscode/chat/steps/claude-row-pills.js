// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row under a Claude Code page's message box, with background work running and the page narrowed: the agent
   map's pill goes up after the model's name, the subagent button goes up with it, and nothing reaches past the
   row's edge. On the stand-in claude program (lib/claude-row-pills.js). */
module.exports = {
  order: 5330,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-pills').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
