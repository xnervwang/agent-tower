// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Antigravity's part of Account & usage in the session list: a bar for each limit `agy usage --json` reports, graded by
   the share left, following a turn's use of the quota, and none on an agy before 1.5.22, on the stand-in agy
   (lib/antigravity-usage.js). */
module.exports = {
  order: 6947,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-usage').run({ page, call, ext, check, shot, until, sleep, root }),
};
