// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The look settings in this workspace's settings (lib/page-parts-workspace.js). */
module.exports = {
  order: 1330,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/page-parts-workspace').run({ page, call, check, shot, until, folder: p.folder, root }),
};
