// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Find in session on a Codex page, the conversation on the stand-in app-server (lib/cx-find.js). */
module.exports = {
  order: 1830,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-find').run({ page, call, check, shot, until, sleep, frameWith }),
};
