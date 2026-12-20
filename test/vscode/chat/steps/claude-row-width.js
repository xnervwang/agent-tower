// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How wide the column of a Claude Code page is and so an edit's row and its box, as the panel lays its column out:
   centred and 1280px at most, its right edge the panel's with the rail turned off and 35px beside the scrollbar
   while it is on, an open request as wide as the message box, at three widths and in a light theme, on the
   stand-in claude program (lib/claude-row-width.js). */
module.exports = {
  order: 2500,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-width').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
