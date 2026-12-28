// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity turn stopped with Stop, which ends in Interrupted alone, and agy killed during a turn, which shows the
   box of a program that exited, on the stand-in agy (lib/antigravity-stop.js). */
module.exports = {
  order: 6940,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, root }) => require('../lib/antigravity-stop').run({ page, call, check, shot, until, sleep, root }),
};
