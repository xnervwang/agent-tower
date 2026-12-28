// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 5270,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until }) => require('../lib/opencode-row-figures').run({ page, call, check, shot, until }),
};
