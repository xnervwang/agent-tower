// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room between a call's name and the file's name on a Read's, an Edit's, a Write's and a NotebookEdit's row of a
   file at the top of the workspace folder, which draws no folder, as on a row that does, on the stand-in claude
   program (lib/claude-root-name-gap.js). */
module.exports = {
  order: 2820,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-root-name-gap').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
