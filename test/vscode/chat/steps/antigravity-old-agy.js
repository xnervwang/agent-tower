// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The warning, once for each version, about an agy older than 1.5.15, which deletes all but its 500 most recent saved
   conversations each time it starts, on the stand-in agy playing old versions (lib/antigravity-old-agy.js). */
module.exports = {
  order: 6945,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, root }) => require('../lib/antigravity-old-agy').run({ page, call, ext, check, shot, until, sleep, root }),
};
