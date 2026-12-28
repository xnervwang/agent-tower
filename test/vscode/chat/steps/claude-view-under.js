// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's command card on a low view narrowed under each step of its view as the Claude Code panel's new look
   narrows it (data-view-under), in a dark and a light theme, on the stand-in claude program (lib/claude-view-under.js). */
module.exports = {
  order: 3950,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-view-under').run({ page, call, check, shot, until, folder: p.folder, root }),
};
