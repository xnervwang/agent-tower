// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the keys go in a Claude Code or OpenCode page's model menu, as in the Claude Code panel's: the model button
   (or the filter box) keeps them, naming the lit row, Up and Down reach the Effort and Ultracode rows, Tab and
   Shift+Tab go between the button and the slider and out of the menu, which closes, the lit row ringed, in a dark, a
   light and a high contrast theme, on the stand-in claude program (lib/claude-model-menu-focus.js). */
module.exports = {
  order: 3170,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-model-menu-focus').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
