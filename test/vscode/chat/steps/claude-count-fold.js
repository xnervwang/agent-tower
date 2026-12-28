// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code Edit's and Write's count with the new look's caret after it, one button named "1 line added, 1 removed,
   diff", in the row's quiet ink and, pointed at, the text's colour, in a dark, a light and both high contrast themes,
   on the stand-in claude program (lib/claude-count-fold.js). */
module.exports = {
  order: 3630,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-count-fold').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
