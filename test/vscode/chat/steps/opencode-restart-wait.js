// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The banner of an OpenCode page while OpenCode waits for a turn to end before it starts again with changed settings:
   shown, shown again after a reload, gone when the setting goes back, and Restart now ending the turn
   (lib/opencode-restart-wait.js). */
module.exports = {
  order: 541,
  needs: [],
  runs: ['fake'],
  run: ({ check, shot, until, sleep, frameWith, second, root, p, OUT }) => require('../lib/opencode-restart-wait').run({ check, shot, until, sleep, frameWith, second, root, home: p.home, out: OUT }),
};
