// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* "· Ultracode" on the model button while Ultracode is on, in the theme's purple held to the Claude Code panel's
   lightness, in a dark, a light and both high contrast themes, on the stand-in claude program
   (lib/claude-ultracode-pill.js). */
module.exports = {
  order: 2210,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ultracode-pill').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
