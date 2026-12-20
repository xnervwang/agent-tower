// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The parts a Claude Code page's own sheets draw in the page's colours, the orange of Agent Tower's icon: a switch
   that is on, the effort slider's fill, the context ring and a running row's mark in a high contrast theme, the
   sign-in page's first way in and an MCP form's Send, in a dark, a light and two high contrast themes, on the
   stand-in claude program (lib/claude-page-colors.js). */
module.exports = {
  order: 4430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-page-colors').run({ page, call, check, shot, until, folder: p.folder, root }),
};
