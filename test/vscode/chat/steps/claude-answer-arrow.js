// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The arrow at the end of the second answer of Claude Code's request card, drawn in lines as the panel's small
   icon, 12px square, in the answer's colour, in a dark, a light and a high contrast theme, on the stand-in claude
   program (lib/claude-answer-arrow.js). */
module.exports = {
  order: 3390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-answer-arrow').run({ page, call, check, shot, until, folder: p.folder, root }),
};
