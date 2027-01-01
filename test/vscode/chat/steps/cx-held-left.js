// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Codex conversation whose holder ends without removing its lock file opens in its waiting tab (lib/cx-held-left.js). */
module.exports = {
  order: 1512,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/cx-held-left').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
