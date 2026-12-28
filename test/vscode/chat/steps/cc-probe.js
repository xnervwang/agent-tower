// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The same two pages, with a click, a key or a turn done on both, to show what a picture of a state alone cannot
   (lib/cc-probe.js). */
module.exports = {
  order: 6630,
  needs: [],
  runs: ['fake'],
  run: ({ ccT, w, p }) => require('../lib/cc-probe').run({ ...ccT, reload: w.reload, openWindow: w.openWindow, user: p.user }),
};
