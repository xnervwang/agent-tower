// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 5280,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p }) => require('../lib/opencode-folded-open-diff').run({ page, call, check, shot, until, folder: p.folder }),
};
