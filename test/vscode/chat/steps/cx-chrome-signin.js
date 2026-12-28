// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1520,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/cx-chrome').runSignIn({ page, call, ext, check, shot, until, sleep, root }),
};
