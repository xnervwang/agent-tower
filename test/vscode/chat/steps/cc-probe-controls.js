// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/* Its share of the probes of lib/cc-probe.js (lib/cc-probe-steps.js): the same two pages, with a click, a key or a turn
   done on both, to show what a picture of a state alone cannot. */
module.exports = {
  order: 6633,
  needs: [],
  runs: ['fake'],
  run: ({ ccT, w, p }) => require('../lib/cc-probe').run({ ...ccT, reload: w.reload, openWindow: w.openWindow, user: p.user }, 'cc-probe-controls',
    (o) => ccT.shot('cc-probe-controls-last', o)),
};
