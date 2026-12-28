// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 250,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p }) => require('../lib/narrow-composer').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder }),
};
