// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A click on the file a Read's row names on a Claude Code page: the lines it read selected, in the group Claude Code's
   panel picks, on the stand-in claude program (lib/claude-open-read-lines.js). */
module.exports = {
  order: 4590,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-open-read-lines').run({ page, call, check, shot, until, folder: p.folder, root }),
};
