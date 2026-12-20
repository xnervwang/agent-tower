// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a Claude Code page puts the rows of its log, matching the Claude Code panel's new look, and the line /copy
   leaves. On the stand-in claude program (lib/claude-log-gaps.js). */
module.exports = {
  order: 6190,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-log-gaps').run({ page, call, check, shot, until, folder: p.folder, root }),
};
