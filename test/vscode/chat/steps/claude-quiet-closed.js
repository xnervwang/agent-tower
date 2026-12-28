// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1690,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, p, root }) => require('../lib/claude-quiet-closed').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, home: p.home, folder: p.folder, root }),
};
