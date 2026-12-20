// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The work plan hooks waiting for trust in Codex: nothing asks as the window loads the plugin or a Codex page opens; a
   message the window sends makes the page ask over its message box and gets no answer, and Trust them on that card
   trusts the hooks, on the stand-in app-server (lib/cx-trustask.js). */
module.exports = {
  order: 1730,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-trustask').run({ page, call, ext, check, shot, until, sleep, frameWith, out: OUT }),
};
