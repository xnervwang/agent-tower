// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, w, ext, check, shot, until, sleep, p, root, OUT }) => require('../lib/reload-page-once').run({ page, call, callNext: w.callNext, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root, user: p.user, out: OUT }),
};
