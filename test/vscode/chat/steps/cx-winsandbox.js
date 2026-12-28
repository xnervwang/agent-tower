// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Windows only: the banner of Codex's Windows sandbox setup, on the stand-in app-server. */
module.exports = {
  order: 1490,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-winsandbox').run({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
