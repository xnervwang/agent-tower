// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A long command output on a Claude Code page folded as the panel's new look folds it: a script's first three and last
   five lines about a row with the count and Open in editor, a listing's first five over the count, a copy taking the
   lines left out, the count's press opening no editor, Find in session going into them; in a dark, a light and a high
   contrast theme, on the stand-in claude program (lib/claude-out-fold.js). */
module.exports = {
  order: 3920,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-out-fold').run({ page, call, check, shot, until, folder: p.folder, root }),
};
