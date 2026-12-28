// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Two windows of one conversation host that start Claude Code each its own way: a window that configures the host
   again stops neither window's conversation's program (lib/host-window-launch.js). */
module.exports = {
  order: 1350,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, second, p, root }) => require('../lib/host-window-launch').run({ check, shot, until, sleep, second, folder: p.folder, home: p.home, root }),
};
