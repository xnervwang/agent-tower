// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Review changes as the first button in a Claude Code conversation's header, where the Claude Code panel's new look
   puts its Review changes button, right after the title (lib/claude-review-head.js). */
module.exports = {
  order: 6320,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-review-head').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
