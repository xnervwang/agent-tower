// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Codex's queue on a Codex page, as Codex's own page lists it: in the bar over the message box's panel, standing still
   as the log scrolls, at most three tenths of the page high and scrolling within itself past that, a line for each
   message (lib/cx-queue-dock.js). */
module.exports = {
  order: 1927,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-queue-dock').run({ page, call, check, shot, until, sleep, frameWith }),
};
