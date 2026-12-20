// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The figures over a Claude Code page's rows of words and thinking: those of the reply each came from, as over its
   calls, the cost so far in a later turn, in the ink, size and opacity of the row's time, in a dark, a light and a
   high contrast theme, wrapping between the figures in a narrow log, on the stand-in claude program
   (lib/claude-row-figures.js). */
module.exports = {
  order: 3910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-figures').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
