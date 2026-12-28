// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The approval mode menu on a Codex page drawn as Codex's permissions dropdown (lib/cx-apprmenu.js). */
module.exports = {
  order: 4690,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-apprmenu').run({ page, call, check, shot, until, sleep, frameWith }),
};
