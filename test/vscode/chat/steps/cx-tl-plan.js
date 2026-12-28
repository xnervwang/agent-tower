// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Codex's rows as its own page draws them, on Codex pages whose conversations the stand-in app-server runs. */
module.exports = {
  order: 1610,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').plan({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
