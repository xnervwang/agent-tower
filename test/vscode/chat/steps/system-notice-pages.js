// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The chat pages of the four agents as pages that put up the core's notifications of the operating system
   (lib/system-notice-pages.js). */
module.exports = {
  order: 6995,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, OUT }) => require('../lib/system-notice-pages').run({ page, call, check, shot, until, sleep, folder: p.folder, root, out: OUT }),
};
