// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1090,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/t3-replies-subagent').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, home: p.home, folder: p.folder, root }),
};
