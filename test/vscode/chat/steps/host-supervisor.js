// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 600,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, w, front, p, withStandIns }) => require('../lib/host-supervisor').run({ page, call, ext, check, shot, until, sleep, frameWith, reload: w.reload, front, folder: p.folder, home: p.agentHome, standIns: withStandIns }),
};
