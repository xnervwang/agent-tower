// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1170,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, w }) => require('../lib/t6-asks-questions').run({ page, call, check, shot, until, sleep, folder: p.folder, root, reload: w.reload }),
};
