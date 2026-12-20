// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The ring round the lit answer of "Switch to bypass permissions?" drawn whole on all four sides, its answers after
   its words rather than in the part that scrolls, in a dark, a light and two high contrast themes and in a window
   too low for the dialog, on the stand-in claude program (lib/claude-bypass-ring.js). */
module.exports = {
  order: 3100,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-bypass-ring').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
