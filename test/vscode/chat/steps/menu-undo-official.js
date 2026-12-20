// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Undo and Redo from the keys, the Command Palette and the Edit menu in Claude Code's own panel, noted to compare
   Agent Tower's pages with (lib/menu-undo-official.js). */
module.exports = {
  order: 6570,
  needs: [],
  runs: ['fake'],
  run: ({ ccT }) => require('../lib/menu-undo-official').run(ccT),
};
