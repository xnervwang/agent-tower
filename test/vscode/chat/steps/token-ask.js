// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The question about a token mode: no page asks when the chat pages of each agent open; the first message on one of
   them has every page ask over its message box and goes on, and Choose a Mode... or Not now there answers it for good
   (lib/token-ask.js). */
module.exports = {
  order: 1740,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, frameWith, p, root, OUT }) => require('../lib/token-ask').run({ page, call, ext, check, shot, until, sleep, frameWith, folder: p.folder, root, out: OUT }),
};
