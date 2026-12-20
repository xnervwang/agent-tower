// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A click on a header of the question card puts the focus on that question's picked answer, else its first, and the
   header of the question shown keeps it, as on the Claude Code panel, in a dark, a light and a high contrast theme,
   on the stand-in claude program (lib/claude-ask-tab-focus.js). */
module.exports = {
  order: 3270,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-tab-focus').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
