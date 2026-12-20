// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The word Error in a getDiagnostics call's box on a Claude Code page, in the Claude Code panel's error ink worked out
   from the theme's error colour, in dark, light and high contrast themes, on the stand-in claude program
   (lib/claude-error-ink.js). */
module.exports = {
  order: 2170,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-error-ink').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
