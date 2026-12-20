// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* "1 of 2 answered" in the question card's main button, its size, its colour held and lit, its place and where it
   does not fit, in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-ask-count.js). */
module.exports = {
  order: 2120,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-ask-count').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
