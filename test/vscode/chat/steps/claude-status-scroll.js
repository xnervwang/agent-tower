// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Status dialog scrolling inside as the Claude Code panel's new look has it, its fades at its foot and top, in a
   dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-status-scroll.js). */
module.exports = {
  order: 2010,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-status-scroll').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
