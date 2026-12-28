// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex page's message box and what is around it, with Codex the stand-in app-server (lib/cx-composer.js). */
module.exports = {
  order: 1550,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith }) => require('../lib/cx-composer').menu({ page, call, ext, check, shot, until, sleep, frameWith }),
};
