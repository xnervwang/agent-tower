// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The same keys on conversations of up to 10,000 rows. It runs only when AGENT_TOWER_CHAT_UI_STEPS names it,
   before a release or after a change to how the page draws its log. */
module.exports = {
  order: 6500,
  needs: [],
  runs: ['fake'],
  onlyPicked: true,
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/typing-lag').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT, long: true }),
};
