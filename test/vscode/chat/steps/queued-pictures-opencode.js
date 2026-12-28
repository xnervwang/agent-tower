// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 560,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, OUT }) => require('../lib/queued-pictures').run({ check, shot, until, sleep, frameWith, second, root, home: p.home, folder: p.folder, out: OUT }, 'opencode'),
};
