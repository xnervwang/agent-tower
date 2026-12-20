// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A reply's image that opens larger reached from the keyboard: Tab with the focus ring, Enter and Space open it, Esc
   gives the focus back (lib/replyimg-keys.js). */
module.exports = {
  order: 4140,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p }) => require('../lib/replyimg-keys').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder }),
};
