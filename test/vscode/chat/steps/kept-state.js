// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* It restarts the extension host, so the steps after it each open the pages they look at and rely on nothing an
   earlier step left. */
module.exports = {
  order: 1480,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w }) => require('../lib/kept-state').run({ page, call, ext, check, shot, until, sleep, hostUp: w.hostUp }),
};
