// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1400,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, until, sleep }) => require('../lib/new-once').run({ page, call, ext, check, until, sleep }),
};
