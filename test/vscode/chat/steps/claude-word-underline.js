// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The underline of the characters a changed line changed, on Claude Code's request card and in its row, in a dark, a
   light and both high contrast themes, on the stand-in claude program (lib/claude-word-underline.js). */
module.exports = {
  order: 2730,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-word-underline').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
