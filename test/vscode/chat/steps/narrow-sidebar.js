// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1450,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p }) => require('../lib/narrow-sidebar').run({ page, call, ext, check, shot, until, sleep, folder: p.folder }),
};
