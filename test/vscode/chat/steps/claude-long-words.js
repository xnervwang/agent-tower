// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where a Claude Code Edit's or Write's long words break on its row, as the Claude Code panel's new look breaks them: a
   <wbr> after a long word's punctuation, its arrows and flags kept on one row, the rows the panel's are on at as many
   columns, on a page 393 and 346 pixels wide in a dark theme and 346 in a light one, on the stand-in claude program
   (lib/claude-long-words.js). */
module.exports = {
  order: 3890,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-long-words').run({ page, call, check, shot, until, folder: p.folder, root }),
};
