// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 890,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/transcript-width').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
