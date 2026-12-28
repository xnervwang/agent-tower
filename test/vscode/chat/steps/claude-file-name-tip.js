// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The hover of the file a Claude Code Read's, Edit's and Write's row names: none on the name, the rest of the path
   in the folder after it, and on a row of Claude's plan file, named "plan", the plan file's whole path, in a dark
   and a light theme, on the stand-in claude program (lib/claude-file-name-tip.js). */
module.exports = {
  order: 3790,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-file-name-tip').run({ page, call, check, shot, until, folder: p.folder, root }),
};
