// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Grep's and a Glob's count that opens the whole result, a NotebookEdit's link to its notebook and a background
   command's Show output, on the stand-in claude program (lib/claude-call-entries.js). */
module.exports = {
  order: 5170,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-call-entries').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
