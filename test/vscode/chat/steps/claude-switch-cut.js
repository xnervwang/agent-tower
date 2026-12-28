// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The words of a Claude Code page's switch line plain while they fit and a button that opens them once a narrowed
   page cuts them short, "Switched model" on a page 330px wide or less, on the stand-in claude program
   (lib/claude-switch-cut.js). */
module.exports = {
  order: 5150,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-switch-cut').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
