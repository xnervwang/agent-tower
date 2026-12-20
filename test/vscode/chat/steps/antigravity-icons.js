// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Antigravity's magenta A in the four places that draw an agent's icon for a conversation, its tab, its session list
   row, the New bar and the Supervisor panel, and the grey letter in none, on the stand-in agy
   (lib/antigravity-icons.js). */
module.exports = {
  order: 6970,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-icons').run({ page, call, ext, check, shot, until, sleep, root }),
};
