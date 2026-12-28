// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Find in session over the lines a Claude Code call's row leaves out of its change, as the panel's find has them:
   counted, shown as the row's text of its own when gone to, the button for them left as it is, hidden again when
   the row folds; the removed lines folded into "N more removed lines" among them; a box of 40 lines scrolled to
   its last; in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-find-rest.js). */
module.exports = {
  order: 4660,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-find-rest').run({ page, call, check, shot, until, folder: p.folder, root }),
};
