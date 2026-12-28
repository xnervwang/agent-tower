// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity conversation's header, in a tab and in the side bar: the title agy gives it, which cannot be renamed
   there, on the stand-in agy (lib/antigravity-page-head.js). */
module.exports = {
  order: 6900,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-page-head').run({ page, call, ext, check, shot, until, sleep, root }),
};
