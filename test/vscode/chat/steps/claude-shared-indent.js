// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The indent a Claude Code Edit's or Write's lines share taking no room on its row, a line's own indent drawn as room
   where it holds a long word, and the lines copied whole, in a dark and a light theme, on the stand-in claude
   program (lib/claude-shared-indent.js). */
module.exports = {
  order: 3700,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-shared-indent').run({ page, call, check, shot, until, folder: p.folder, root }),
};
