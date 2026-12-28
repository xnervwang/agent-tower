// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1390,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/shared-page').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
