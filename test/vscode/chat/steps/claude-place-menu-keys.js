// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the keys pressed in the menu of places of a Claude Code request go, as from the Claude Code panel's menu: on to
   VS Code, answering nothing, but for those that move in it (lib/claude-place-menu-keys.js). */
module.exports = {
  order: 2710,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-place-menu-keys').run({ page, call, check, shot, until, folder: p.folder, root }),
};
