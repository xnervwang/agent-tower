// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 240,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, real, line }) => require('../lib/gap-page').run({ page, call, ext, check, shot, until, sleep, frameWith, real, line }),
};
