// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 440,
  needs: [],
  runs: ['fake'],
  run: ({ withStandIns, page, call, check, shot, until, sleep, frameWith, p, closeChat }) => withStandIns(() => require('../lib/old-links').run({ page, call, check, shot, until, sleep, frameWith, home: p.agentHome, closeChat })),
};
