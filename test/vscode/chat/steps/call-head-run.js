// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The head of a call's row on a Claude Code page, written as one run of text that wraps back to the row's left, its
   state beside the words or under them, on the stand-in claude program (lib/call-head-run.js). */
module.exports = {
  order: 6210,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/call-head-run').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
