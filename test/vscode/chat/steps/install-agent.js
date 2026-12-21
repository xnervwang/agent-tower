// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An agent that is not installed, installed from Agent Tower's dialog with stand-ins for the makers' download tools on
   the window's PATH, in a window of its own (lib/install-agent.js). */
module.exports = {
  order: 6975,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root, OUT }) => require('../lib/install-agent').run({ check, shot, until, sleep, ownWindow, root, OUT }),
};
