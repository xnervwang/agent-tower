// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Sketch on each agent's page: opened from "+", "@" and "/", a line attached flying into its card and sent with the
   message, and left out of the menus while a request waits and in a Codex page's goal mode (lib/sketch-pages.js). */
module.exports = {
  order: 4160,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/sketch-pages').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
