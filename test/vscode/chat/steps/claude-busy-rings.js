// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Claude Code's Permission rules dialog while Remove rule waits for the program: Removing… shows after the turning
   ring, as wide as Remove rule, the row of buttons is drawn busy and the dialog keeps its height; on the stand-in
   claude program (lib/claude-busy-rings.js). */
module.exports = {
  order: 2550,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-busy-rings').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
