// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The list of the files a Claude Code Glob or Grep found, which its count at the row's right folds under the row, as
   the Claude Code panel's new look draws it, in Dark 2026 and Light 2026, on the stand-in claude program
   (lib/claude-search-list.js). */
module.exports = {
  order: 5900,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-search-list').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
