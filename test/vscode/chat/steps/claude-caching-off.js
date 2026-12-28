// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The warning that a variable turns prompt caching off, on top of the message box with the program's words, and its
   × (Don't show again), which keeps it away in a new conversation too, on the stand-in claude program
   (lib/claude-caching-off.js). */
module.exports = {
  order: 4344,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-caching-off').run({ page, call, check, shot, until, folder: p.folder, root }),
};
