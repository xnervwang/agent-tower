// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The box over a Codex conversation's context ring once the work plan is in its context: the work plan's line under
   Total; the information box keeps its six rows (lib/cx-planhover.js). */
module.exports = {
  order: 5470,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-planhover').run({ page, call, check, shot, until, sleep, frameWith }),
};
