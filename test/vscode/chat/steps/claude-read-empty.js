// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* "Empty file" at the right of a Claude Code Read's row for a file with nothing in it, where "lines 1-5" goes, as the
   Claude Code panel's new look writes it, in a dark, a light and both high contrast themes, on the stand-in claude
   program (lib/claude-read-empty.js). */
module.exports = {
  order: 3660,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-read-empty').run({ page, call, check, shot, until, folder: p.folder, root }),
};
