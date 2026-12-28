// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code reply's time line at the start of its first line: the first
   word of a heading or a paragraph 0.7 of the time line's font size after it, the time line in a heading's ink, and
   a heading's second line starting from the column's edge on a narrow reply (lib/claude-time-line-prefix.js). */
module.exports = {
  order: 6240,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-time-line-prefix').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
