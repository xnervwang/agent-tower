// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1827,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root }) => require('../lib/scheduled-command-wake-new').run({ check, shot, until, sleep, ownWindow, root }),
};
