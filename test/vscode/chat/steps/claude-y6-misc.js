// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* /reset lighting Clear session, /copy's words, a table's long words breaking, Needs input's pill, the sidebar's +
   reading New Session and Ctrl+Esc from the sidebar's message box to the file editor, on the stand-in claude
   program (lib/claude-y6-misc.js). */
module.exports = {
  order: 4890,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, p, root }) => require('../lib/claude-y6-misc').run({ page, call, ext, check, shot, until, folder: p.folder, root }),
};
