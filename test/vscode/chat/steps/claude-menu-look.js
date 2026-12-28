// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The / and @ lists' corners and shadow, the / list's inks, its lit row and where a row's words start, and the
   words of an empty list of files, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-menu-look.js). */
module.exports = {
  order: 4570,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-menu-look').run({ page, call, check, shot, until, folder: p.folder, root }),
};
