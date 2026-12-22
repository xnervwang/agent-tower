// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Sign In to an Agent for Antigravity on a channel whose agy is signed in, and on one whose is not, on the stand-in agy
   (lib/antigravity-signin.js). */
module.exports = {
  order: 6925,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, root }) => require('../lib/antigravity-signin').run({ page, call, check, shot, until, sleep, root }),
};
