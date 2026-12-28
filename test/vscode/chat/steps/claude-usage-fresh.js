// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Account and usage asks the program for its figures as it opens, and Context usage names the model of its account,
   on the stand-in claude program (lib/claude-usage-fresh.js). */
module.exports = {
  order: 5870,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-usage-fresh').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
