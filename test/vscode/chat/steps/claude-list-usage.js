// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The usage meter in the Claude Code block of Account & usage in Claude Code's session list: a bar for each of the
   plan's windows, with those near or at their limit shown while the section is folded, in a Claude Code page's
   colours, and View details and the section's head from there, on the stand-in claude program
   (lib/claude-list-usage.js). */
module.exports = {
  order: 4350,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-list-usage').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
