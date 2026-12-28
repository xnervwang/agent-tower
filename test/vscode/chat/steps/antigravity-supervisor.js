// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity conversation as a supervisor: listed as one, its gold crown on magenta in the Supervisor panel, and the plan
   bar of the conversation it leads naming it in magenta, on the stand-in agy and the fake backend
   (lib/antigravity-supervisor.js). */
module.exports = {
  order: 6960,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-supervisor').run({ page, call, ext, check, shot, until, sleep, root }),
};
