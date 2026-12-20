// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 620,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, chatUris, p }) => require('../lib/sidebar').run({ page, call, ext, check, shot, until, sleep, frameWith, chatUris, folder: p.folder }),
};
