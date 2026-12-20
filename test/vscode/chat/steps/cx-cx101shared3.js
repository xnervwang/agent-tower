// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Your message and a shell call's box on a Codex page, drawn as on a Claude Code page: the message box's edge, bar
   and room, Show more on the message's fill, and a message exactly as long as a fold shows whole; the shell call
   box's well, edge and room, and its programs' names (lib/cx-cx101shared3.js). */
module.exports = {
  order: 5750,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/cx-cx101shared3').run({ page, call, check, shot, until, sleep, frameWith }),
};
