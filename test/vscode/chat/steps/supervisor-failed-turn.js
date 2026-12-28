// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 371,
  needs: [],
  runs: ['fake'],
  run: ({ withStandIns, page, call, ext, check, shot, until, sleep, frameWith, front, p }) => withStandIns(() => require('../lib/supervisor-failed-turn').run({ page, call, ext, check, shot, until, sleep, frameWith, front, folder: p.folder, home: p.agentHome })),
};
