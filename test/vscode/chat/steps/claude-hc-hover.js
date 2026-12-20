// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row of the menu of places and the question card's answer under the pointer as Claude Code's panel draws them,
   in two high contrast themes, Dark Modern and Light Modern, on the stand-in claude program (lib/claude-hc-hover.js). */
module.exports = {
  order: 2450,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-hc-hover').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
