// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The view of every Claude Code request card, with a command or not, as the Claude Code panel works it out for a card
   over its message box, and the boxes held to 40% of it, on two page heights and in a dark and a light theme, on the
   stand-in claude program (lib/claude-request-view.js). */
module.exports = {
  order: 3400,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-request-view').run({ page, call, check, shot, until, folder: p.folder, root }),
};
