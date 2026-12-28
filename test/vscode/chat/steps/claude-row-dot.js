// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The dots of a Claude Code page's call rows: a hollow ring in the quiet ink on a declined, a stopped and an
   interrupted call and on one the turn left running, as the Claude Code panel's new look draws them, the filled
   green and red dots of the others, in Dark 2026, Light 2026 and the two high contrast themes, on the stand-in
   claude program (lib/claude-row-dot.js). */
module.exports = {
  order: 2910,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-dot').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
