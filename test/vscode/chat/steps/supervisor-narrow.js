// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Supervisor panel's rows at 300 and 500 pixels: a ticked row's state and "a supervisor" drawn whole, on a line
   of their own where the panel is narrow, and the Supervisor box naming a conversation with no message yet as its
   row does (lib/supervisor-narrow.js). */
module.exports = {
  order: 6130,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT }) => require('../lib/supervisor-narrow').run({ page, call, check, shot, until, sleep, out: OUT }),
};
