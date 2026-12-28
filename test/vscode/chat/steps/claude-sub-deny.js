// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A subagent's requests turned down on the page, with No on one card and Esc on the next, are answered as Claude
   Code's panel answers them: denied, in the program's words for a subagent's refused call, without interrupting, so
   the subagent goes on and the turn ends with no Interrupted row, on the stand-in claude program
   (lib/claude-sub-deny.js). */
module.exports = {
  order: 5090,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-sub-deny').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
