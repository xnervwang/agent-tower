// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The shape of a Claude Code page's log bar, its model popup's list's bar and its Status dialog's bar, as the Claude
   Code panel's new look shapes its own, in a dark and a light theme, on the stand-in claude program
   (lib/claude-scrollbar-shape.js). */
module.exports = {
  order: 3590,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-scrollbar-shape').run({ page, call, check, shot, until, folder: p.folder, root }),
};
