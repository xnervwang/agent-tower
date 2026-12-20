// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How far a Codex page's switches and what it remembers reach, in this window and a second one opened beside it on the
   same folder, each running its own engine as this run's settings have it: a model picked in one conversation, the
   IDE context switch, the approval mode picked last, a draft left in a closed conversation and the place a
   conversation the sidebar shows again was read at, on the stand-in app-server (lib/cx-scope.js). */
module.exports = {
  order: 2870,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, w, check, shot, until, sleep, OUT }) => require('../lib/cx-scope').run({ page, call, ext, win: w, check, shot, until, sleep, out: OUT }),
};
