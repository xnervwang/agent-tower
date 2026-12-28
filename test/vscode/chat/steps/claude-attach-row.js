// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The cards over a Claude Code conversation's message box share one row, and a card that does not fit is cut short,
   like the Claude Code panel's pills (lib/claude-attach-row.js). */
module.exports = {
  order: 6060,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-attach-row').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
