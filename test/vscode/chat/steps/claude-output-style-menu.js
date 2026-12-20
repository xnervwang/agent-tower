// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Output styles menu over the message box, opened from Customize's Output styles as in the Claude Code panel's
   new look, with its keys and Build a custom style, on the stand-in claude program
   (lib/claude-output-style-menu.js). */
module.exports = {
  order: 6360,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-output-style-menu').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
