// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The channel button of a Codex conversation left open while agentTower.chat.codex.channels changes: it comes up
   with a second channel, reading the one the conversation runs on, whose app-server goes on, and goes with one
   channel left, on the stand-in app-server (lib/cx-channel-options.js). */
module.exports = {
  order: 2860,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, OUT }) => require('../lib/cx-channel-options').run({ page, call, check, shot, until, sleep, frameWith, out: OUT }),
};
