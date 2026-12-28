// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1630,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').commands({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
