// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 880,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p }) => require('../lib/claude-focus-kept').run({ page, call, check, shot, until, sleep, folder: p.folder, home: p.home }),
};
