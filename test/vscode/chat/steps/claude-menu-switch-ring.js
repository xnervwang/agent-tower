// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Ultracode's row in the model menu and the command menu under the pointer, after a press and with the keys on it,
   in a dark, a light and the two high contrast themes, on the stand-in claude program (lib/claude-menu-switch-ring.js). */
module.exports = {
  order: 2850,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-menu-switch-ring').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
