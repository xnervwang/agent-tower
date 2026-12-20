// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The menu of places once the keys move its focus as Claude Code's panel draws it: marked "keys", the row with the
   focus on the fill and framed by a line of the accent in place of its ring, in two high contrast themes, Dark Modern
   and Light Modern, on the stand-in claude program (lib/claude-place-keys.js). */
module.exports = {
  order: 2960,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-place-keys').run({ page, call, check, shot, until, folder: p.folder, root }),
};
