// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An OpenCode request to run a command with a right-to-left override, a zero width space, an escape and a bell in
   it, its card showing each as «U+XXXX» in a box of its own, on the fake backend (lib/hidden-command-card.js). */
module.exports = {
  order: 5595,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, root }) => require('../lib/hidden-command-card').openCode({ page, call, check, shot, until, sleep, frameWith, root }),
};
