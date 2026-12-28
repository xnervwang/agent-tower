// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Review changes in an OpenCode conversation's header, read only when clicked (lib/oc-review-changes.js). */
module.exports = {
  order: 430,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p }) => require('../lib/oc-review-changes').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder }),
};
