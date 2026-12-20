// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 330,
  needs: [],
  runs: ['fake'],
  run: ({ withStandIns, page, call, ext, check, shot, until, sleep, frameWith, p, root, plansDir }) => withStandIns(() => require('../lib/unwatched').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, plans: plansDir })),
};
