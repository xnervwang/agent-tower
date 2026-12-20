// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The context share and the model on a Claude Code call's and reply's lines: of the model's whole window, not the one
   the program lowers to compact sooner, and the model without the [1m] mark where the pick resolves without it, in
   the row's ink at the stamp's size and opacity, in a dark, a light and a high contrast theme, on the stand-in
   claude program (lib/claude-figures-window.js). */
module.exports = {
  order: 3760,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-figures-window').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
