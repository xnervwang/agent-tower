// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The same conversation with its compaction inside a turn: the page opens with the rest of that turn's reply alone
   under the compaction's line (lib/claude-older-half.js). */
module.exports = {
  order: 3050,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, frameWith, p, root }) => require('../lib/claude-older-half').run({ page, call, check, shot, until, frameWith, folder: p.folder, root, home: p.home }),
};
