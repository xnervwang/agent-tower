// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1540,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, root }) => require('../lib/cx-chrome').runSettings({ page, call, ext, check, shot, until, sleep, frameWith, root }),
};
