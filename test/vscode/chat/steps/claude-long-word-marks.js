// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The marks a Claude Code page's call row puts on a long line it cuts short, placed as in the Claude Code panel's
   new look by how much of the line the row shows, so they appear on a narrow page and not on a wide one
   (lib/claude-long-word-marks.js). */
module.exports = {
  order: 6340,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-long-word-marks').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
