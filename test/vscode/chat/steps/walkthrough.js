// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1320,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, check, shot, until, sleep }) => require('../lib/walkthrough').run({ page, call, check, shot, until, sleep }),
};
