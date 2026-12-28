// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1050,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, w }) => require('../lib/t2-cards-late').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, reload: w.reload, home: p.home }),
};
