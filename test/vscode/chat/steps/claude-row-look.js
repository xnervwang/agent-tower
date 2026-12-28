// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A narrow Claude Code page's column and call rows: its 16px margin, a row's box, the words' weight and the arrow
   (lib/claude-row-look.js). */
module.exports = {
  order: 1960,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-row-look').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
