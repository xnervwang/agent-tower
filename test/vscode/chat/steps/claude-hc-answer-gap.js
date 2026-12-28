// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The answers of Claude Code's command card and plan card 4px apart in a dark and a light theme and 8px apart in
   both high contrast themes, as the Claude Code panel's new look keeps them, on the stand-in claude program
   (lib/claude-hc-answer-gap.js). */
module.exports = {
  order: 2590,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-hc-answer-gap').run({ page, call, check, shot, until, folder: p.folder, root }),
};
