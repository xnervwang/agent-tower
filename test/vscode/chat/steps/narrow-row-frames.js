// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row under a narrow message box is drawn fitted from the first frame of a new width and of a part that comes
   into it, on each agent's page in a dark and a light theme (lib/narrow-row-frames.js). */
module.exports = {
  order: 6480,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/narrow-row-frames').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
