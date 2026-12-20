// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 6410,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/claude-page-steady').runCodex({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
