// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's cards in the two high contrast themes, where the panel's new look differs from a dark or light theme:
   an Edit's −N, the menu of places' row with the focus, the question card's answers and their round buttons, and the
   ring of the answer with the focus, which a click leaves there, on the stand-in claude program (lib/claude-hc.js). */
module.exports = {
  order: 2000,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-hc').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
