// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The images a running Codex turn looks at from one script stay one gallery as the script ends, on the stand-in app-server. */
module.exports = {
  order: 1750,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-timeline-rows').galleryLive({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder }),
};
