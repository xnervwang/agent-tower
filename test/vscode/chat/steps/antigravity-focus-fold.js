// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Focus view on an Antigravity page: a turn's thought and call fold into one row, opened and folded again with a click,
   on the stand-in agy (lib/antigravity-focus-fold.js). */
module.exports = {
  order: 6930,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, root }) => require('../lib/antigravity-focus-fold').run({ page, call, check, shot, until, root }),
};
