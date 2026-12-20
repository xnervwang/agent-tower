// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The stops of Tab in the model menu of a Claude Code and an OpenCode page: one Tab from the button the menu opens from
   reaches the effort slider, as in the Claude Code panel's model menu, on the stand-in claude program
   (lib/claude-model-menu-tab.js). */
module.exports = {
  order: 2440,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-model-menu-tab').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
