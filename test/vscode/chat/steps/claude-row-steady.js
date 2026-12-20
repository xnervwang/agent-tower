// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The subagent filter's pill first of the row's right-hand buttons, before the prompt cache's clock, so that its
   changing words move no other part of the row, on a Claude Code page on the stand-in claude program and an OpenCode
   page on the fake backend (lib/claude-subview-first.js). */
/* The row under the message box holds still as the mode picker shows another mode, on a Claude Code page on the
   stand-in claude program and an OpenCode page on the fake backend (lib/claude-row-steady.js). */
module.exports = {
  order: 4830,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-steady').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
