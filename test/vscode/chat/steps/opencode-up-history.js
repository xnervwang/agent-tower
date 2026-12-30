// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 3540,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/up-history').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }, 'opencode'),
};
