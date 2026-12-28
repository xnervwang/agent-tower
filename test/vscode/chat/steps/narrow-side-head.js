// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1460,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep }) => require('../lib/narrow-side-head').run({ page, call, ext, check, shot, until, sleep }),
};
