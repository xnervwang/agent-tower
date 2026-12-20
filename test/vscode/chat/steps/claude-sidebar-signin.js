// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1160,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root, chatUris }) => require('../lib/t5-signin-sidebar').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root, chatUris }),
};
