// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The working line of a Claude Code turn whose model call is retried: the reason on the row and "Retrying in 15s ·
   attempt 7 of 15" under it, in a dark and a light theme, on the stand-in claude program (lib/claude-retry-note.js). */
module.exports = {
  order: 4990,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-retry-note').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
