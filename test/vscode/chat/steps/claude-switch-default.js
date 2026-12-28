// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The line across a Claude Code page's log once Default is picked again from the model menu, which names the model
   the program set, and the menu's foot on the inside of the message box's edge, in a dark and a light theme, on the
   stand-in claude program (lib/claude-switch-default.js). */
module.exports = {
  order: 3060,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-switch-default').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
