// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* How the menu of places of a Claude Code request closes as the Claude Code panel closes it: a turn of the wheel or a
   right click beside it, the focus moving elsewhere in the page or out of its window (lib/claude-place-menu-close.js). */
module.exports = {
  order: 2240,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-place-menu-close').run({ page, call, check, shot, until, folder: p.folder, root }),
};
