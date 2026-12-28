// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 2890,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/stop-codex-relaunch').run({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
