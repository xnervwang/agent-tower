// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 6440,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, OUT }) => require('../lib/reply-flicker').runCodex({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, out: OUT }),
};
