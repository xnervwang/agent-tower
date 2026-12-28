// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 352,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep }) => require('../lib/side-page-id').run({ page, call, ext, check, shot, until, sleep }),
};
