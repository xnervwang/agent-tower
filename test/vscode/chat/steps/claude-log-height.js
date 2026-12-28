// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page about 393 pixels wide keeps its log's height through a turn of two denied commands, their rows'
   time lines wrapping inside the column, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-log-height.js). */
module.exports = {
  order: 2830,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-log-height').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
