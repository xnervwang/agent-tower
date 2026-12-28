// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A background command's row, hover text and details on the Agent map have the whole description its Bash call was
   given, as the Claude Code panel shows them, the details' title at most three lines, on the stand-in claude
   program (lib/claude-map-task-title.js). */
module.exports = {
  order: 4960,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-map-task-title').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
