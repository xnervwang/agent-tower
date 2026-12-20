// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The corners of the rows of a Claude Code conversation's command menu, its sections' names and the lines between
   them, and the version row at its foot, as Claude Code's panel draws them in its new look, in a dark, a light and
   two high contrast themes, on the stand-in claude program (lib/claude-command-sections.js). */
module.exports = {
  order: 3200,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-sections').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
