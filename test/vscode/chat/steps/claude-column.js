// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How wide a Claude Code page's column is at five widths of the page, as the Claude Code panel's new look lays out its
   own: the same margin at both sides, at least the rail's room at the right while it shows, the message box and an
   open request over the same column, in a dark, a light and a high contrast theme and with conversation navigation
   off, on the stand-in claude program (lib/claude-column.js). */
module.exports = {
  order: 2900,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-column').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
