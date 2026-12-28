// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
module.exports = {
  order: 980,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, OUT }) => require('../lib/agent-terminal-open').runCodex({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, out: OUT }),
};
