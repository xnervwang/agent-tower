// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root, w }) => require('../lib/views-first-reload').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root, reload: w.reload }),
};
