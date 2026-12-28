// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A mouse button pressed on the menu of places of a Claude Code request moving no focus, as the Claude Code panel's
   new look has it: on an item, on the menu's edge, the keys still moving the focus (lib/claude-place-menu-press.js). */
module.exports = {
  order: 2610,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-place-menu-press').run({ page, call, check, shot, until, folder: p.folder, root }),
};
