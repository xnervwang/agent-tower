// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The auto mode line at the top of a Claude Code page's message box as Claude Code's panel draws it, in a dark, a
   light and a high contrast theme, on the stand-in claude program (lib/claude-mode-line-look.js). */
module.exports = {
  order: 2100,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-mode-line-look').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
