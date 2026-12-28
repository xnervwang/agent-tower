// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the focus goes as the Command Palette closes over Claude Code's own panel and over Agent Tower's Claude Code
   and Codex pages, and the palette's Undo with the focus in Claude Code's side bar view, noted (lib/menu-undo-probe.js). */
module.exports = {
  order: 6580,
  needs: [],
  runs: ['fake'],
  run: ({ ccT }) => require('../lib/menu-undo-probe').run(ccT),
};
