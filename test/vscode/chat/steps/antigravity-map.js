// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* An Antigravity page's Agent map in Antigravity's words: Work left running's note, a Stop's hover text and why another
   cannot stop, on the stand-in agy with the map a host would send (lib/antigravity-map.js). */
module.exports = {
  order: 6950,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, root }) => require('../lib/antigravity-map').run({ page, call, check, shot, until, sleep, root }),
};
