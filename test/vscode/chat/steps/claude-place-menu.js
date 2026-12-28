// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the menu of places of a Claude Code request opens, from the arrow at the second answer's end and from the
   place, on a wide and a narrow page, as the Claude Code panel puts it (lib/claude-place-menu.js). */
module.exports = {
  order: 2020,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-place-menu').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
