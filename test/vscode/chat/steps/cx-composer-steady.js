// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex page's message box keeps its bottom edge and its row of buttons in place while a turn starts, streams its
   reply, runs a command and ends, on the stand-in app-server (lib/cx-composer-steady.js). */
module.exports = {
  order: 6380,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-composer-steady').run({ page, call, check, shot, until, sleep, frameWith }),
};
