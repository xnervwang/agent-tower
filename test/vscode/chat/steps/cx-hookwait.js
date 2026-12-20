// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The Codex page's own message while the work plan hooks wait for trust: it goes at once, the page asks over its
   message box, Show the hooks lists them and Not now dismisses the question, on the stand-in app-server
   (lib/cx-hookwait.js). */
module.exports = {
  order: 3150,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-hookwait').run({ page, call, ext, check, shot, until, sleep, frameWith, out: OUT }),
};
