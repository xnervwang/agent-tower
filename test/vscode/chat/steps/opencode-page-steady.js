// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 6420,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, OUT }) => require('../lib/claude-page-steady').runOpenCode({ page, call, check, shot, until, sleep, out: OUT }),
};
