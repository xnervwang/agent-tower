// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Two windows of one conversation host, each with its own prompt suggestions setting (lib/host-window-settings.js). */
module.exports = {
  order: 1340,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, second, p, root }) => require('../lib/host-window-settings').run({ check, shot, until, second, folder: p.folder, root }),
};
