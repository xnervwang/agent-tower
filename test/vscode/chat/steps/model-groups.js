// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 300,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, check, until, sleep, shot, frameWith, real }) => require('../lib/model-groups').run({ page, call, check, until, sleep, shot, frameWith, real }),
};
