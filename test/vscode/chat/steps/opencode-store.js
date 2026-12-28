// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 280,
  needs: [],
  runs: ['fake', 'real'],
  run: ({ page, call, check, shot, until, sleep, frameWith, real, p }) => require('../lib/opencode-store').run({ page, call, check, shot, until, sleep, frameWith, real, home: p.agentHome, folder: p.folder }),
};
