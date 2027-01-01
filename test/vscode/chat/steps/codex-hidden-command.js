// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex request to run a command with a right-to-left override, a zero width space, an escape and a bell in it,
   its card showing each as «U+XXXX» in a box of its own, on the stand-in app-server (lib/hidden-command-card.js). */
module.exports = {
  order: 1695,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, root }) => require('../lib/hidden-command-card').codex({ page, call, check, shot, until, sleep, frameWith, root }),
};
