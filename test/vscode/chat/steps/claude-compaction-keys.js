// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A compaction's line on a Claude Code page, used from the keyboard: Tab reaches it with the focus ring round the
   whole line, Enter opens its summary and Space closes it. In a dark, a light and a high contrast theme, on the
   stand-in claude program (lib/claude-compaction-keys.js). */
module.exports = {
  order: 5460,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-compaction-keys').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
