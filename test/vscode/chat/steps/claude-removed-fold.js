// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How a Claude Code page's call row folds the removed lines of an edit that changes all of its 14 lines, as the
   Claude Code panel's new look does: 2 of them, "12 more removed lines" and 3 added on a page 346 pixels wide, 3,
   "11 more removed lines" and 6 on one 566 pixels wide, the row's button showing them all, in a dark, a light and a
   high contrast theme, on the stand-in claude program (lib/claude-removed-fold.js). */
module.exports = {
  order: 3450,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-removed-fold').run({ page, call, check, shot, until, folder: p.folder, root }),
};
