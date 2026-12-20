// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Icons a Claude Code page takes from the Claude Code panel's own drawings: the small arrows after "More", "N more
   lines" and "N more options", the hooked arrows of a command's card, the carets on the cards' fold buttons and on
   the second answer, and the question card's cross. In a dark, a light and a high contrast theme, on the stand-in
   claude program (lib/claude-panel-icons.js). */
module.exports = {
  order: 5420,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-panel-icons').run({ page, call, check, shot, until, folder: p.folder, root }),
};
