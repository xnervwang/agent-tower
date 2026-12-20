// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 380,
  needs: [],
  runs: ['fake'],
  run: ({ withStandIns, page, call, check, shot, until, sleep, frameWith, p, closeChat }) => withStandIns(() => require('../lib/links-closed').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, home: p.agentHome, closeChat })),
};
