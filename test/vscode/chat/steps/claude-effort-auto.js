// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The effort slider while the program has not said the level it applies, and a model whose entry leaves
   supportsEffort out, on the stand-in claude program (lib/claude-effort-auto.js). */
module.exports = {
  order: 2680,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-effort-auto').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
