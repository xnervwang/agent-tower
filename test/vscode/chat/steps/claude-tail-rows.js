// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The same gap between call rows whether they run or have ended and whether they take one line or two, and one
   caret after an Agent row's title, on a Claude Code page, from view-model items (lib/claude-tail-rows.js). */
module.exports = {
  order: 4300,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-tail-rows').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
