// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex sub-agent that asks to run a command once its parent's turn is over: answered, the background agents panel
   lists it again and the parent shows no turn at work; after Stop all the panel goes and the parent still runs
   nothing (lib/cx-bgstop.js). */
module.exports = {
  order: 5110,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-bgstop').run({ page, call, check, shot, until, sleep, frameWith }),
};
