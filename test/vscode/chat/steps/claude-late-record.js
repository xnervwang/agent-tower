// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A reply its program records in the transcript after the turn ended is the conversation's own, not another
   process's turn: the program goes on (lib/claude-late-record.js). */
module.exports = {
  order: 5060,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-late-record').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
