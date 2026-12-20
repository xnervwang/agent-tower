// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 6450,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, OUT }) => require('../lib/reply-flicker').runSide({ page, call, ext, check, shot, until, sleep, folder: p.folder, out: OUT }),
};
