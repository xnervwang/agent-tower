// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1470,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT, p, w }) => require('../lib/big-history').run({ page, call, check, shot, until, sleep, frameWith, out: OUT, folder: p.folder, proc: w.proc }),
};
