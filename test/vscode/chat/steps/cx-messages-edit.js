// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 1590,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-messages').editStep({ page, call, check, shot, until, sleep, frameWith, folder: p.folder }),
};
