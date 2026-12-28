// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn the stand-in runs live, a row of each kind, and a conversation opened again (lib/cx-timeline-rows.js live). */
module.exports = {
  order: 1670,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').live({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
