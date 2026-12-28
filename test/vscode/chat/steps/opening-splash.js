// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The block each agent's chat page shows while its conversation opens, in a tab, in the sidebar and after a reload
   (lib/opening-splash.js). */
const path = require('path');
module.exports = {
  order: 460,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/opening-splash').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root, hold: path.join(root, 'hold-open') }),
};
