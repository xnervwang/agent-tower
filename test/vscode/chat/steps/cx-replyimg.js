// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A reply's local images on a Codex page held to the 8 MB limit of the other pages (lib/cx-replyimg.js). */
module.exports = {
  order: 4130,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p }) => require('../lib/cx-replyimg').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder }),
};
