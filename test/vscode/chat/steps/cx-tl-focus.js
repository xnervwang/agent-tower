// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Focus view on a long Codex turn, folded as Codex's panel groups it (lib/cx-timeline-rows.js focus). */
module.exports = {
  order: 1660,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').focus({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
