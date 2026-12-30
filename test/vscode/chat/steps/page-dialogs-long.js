// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The boxes a chat page draws over itself keep their buttons in view however long their words, the long part
   scrolling inside the box (lib/page-dialogs-long.js). */
module.exports = {
  order: 4545,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith }) => require('../lib/page-dialogs-long').run({ page, call, check, shot, until, sleep, frameWith }),
};
