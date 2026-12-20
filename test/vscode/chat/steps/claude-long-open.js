// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long Claude Code conversation shows its last reply soon after it is opened, as Claude Code's panel does
   (lib/claude-long-open.js). */
module.exports = {
  order: 820,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, OUT }) => require('../lib/claude-long-open').run({ page, call, check, shot, until, folder: p.folder, home: p.home, out: OUT }),
};
