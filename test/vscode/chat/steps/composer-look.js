// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The message box's ground, edge and shadow on each agent's empty page, in three themes (lib/composer-look.js). */
module.exports = {
  order: 1900,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/composer-look').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
