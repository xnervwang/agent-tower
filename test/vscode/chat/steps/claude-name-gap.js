// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The room between a call's name and the file's name on a Read's and an Edit's row, a space of the name's font and
   3px as the Claude Code panel leaves it, in a dark and a light theme, on the stand-in claude program
   (lib/claude-name-gap.js). */
module.exports = {
  order: 2360,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-name-gap').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
