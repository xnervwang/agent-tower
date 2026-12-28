// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rail of a Claude Code and an OpenCode page beside the log's scrollbar and beside an open request right above
   the message box: a command's approval, a question and a plan, on pages about 300, 700 and 1200 pixels wide, the
   rail clear of the scrollbar and of the card (lib/rail-clear.js). */
module.exports = {
  order: 6290,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/rail-clear').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
