// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity supervisor asking for a temporary Antigravity conversation with steward-relay.js --open --temp while
   the conversation host runs agy 1.5.18: the host turns it down with the reason and starts nothing, and an ordinary
   --open still opens one (lib/antigravity-temp-open.js). */
module.exports = {
  order: 6967,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, ownWindow, root, OUT }) => require('../lib/antigravity-temp-open').run({ check, shot, until, sleep, ownWindow, root, OUT }),
};
