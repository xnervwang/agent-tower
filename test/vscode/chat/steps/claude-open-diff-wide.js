// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Open diff on a wide Claude Code page's Edit rows: drawn and opening the diff where it has room before the counts,
   not drawn where a long folder runs up to them, the pointer there finding the folder's words, in a dark, a light
   and a high contrast theme, on the stand-in claude program (lib/claude-open-diff-wide.js). */
module.exports = {
  order: 5160,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-open-diff-wide').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
