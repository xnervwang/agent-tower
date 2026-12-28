// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code page whose system scroll bars change between floating and taking room reports no ResizeObserver loop
   error, its body's data-standing-bars and the log's lane following the change, on the stand-in claude program
   (lib/claude-bars-flip.js). */
module.exports = {
  order: 5690,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-bars-flip').run({ page, call, check, shot, until, folder: p.folder, root }),
};
