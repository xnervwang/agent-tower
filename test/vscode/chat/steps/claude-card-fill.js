// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The colour a request card's command lines and the boxes of a WebFetch's address and a WebSearch's query are drawn
   in, each from its own colour, in a dark theme with its own text colour and with one the lift changes, a light and a
   high contrast theme, on the stand-in claude program (lib/claude-card-fill.js). */
module.exports = {
  order: 2650,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-card-fill').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
