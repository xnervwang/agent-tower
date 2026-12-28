// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A code review on a Codex page, in a tab and in the side bar: its prompt drawn as a message of yours, and the review's
   work folded into Worked under it, on the stand-in app-server (lib/cx-cxreview.js). */
module.exports = {
  order: 4740,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-cxreview').run({ page, call, ext, check, shot, until, sleep, frameWith }),
};
