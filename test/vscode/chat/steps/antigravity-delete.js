// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Deleting Antigravity conversations from the session list, ordinary and temporary, on the stand-in agy playing a version
   that can (its own, 1.5.32) and one that cannot (1.5.18), which says why (lib/antigravity-delete.js). */
module.exports = {
  order: 6946,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-delete').run({ page, call, ext, check, shot, until, sleep, root }),
};
