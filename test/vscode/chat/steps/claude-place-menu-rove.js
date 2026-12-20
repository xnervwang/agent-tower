// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The pointer and the keys taking turns over the menu of places of a Claude Code request, as the Claude Code panel's
   new look has them: the row under the pointer lit, the keys moving on from it, Enter and Space picking it, in a
   dark, a light and a high contrast theme (lib/claude-place-menu-rove.js). */
module.exports = {
  order: 3140,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-place-menu-rove').run({ page, call, check, shot, until, folder: p.folder, root }),
};
