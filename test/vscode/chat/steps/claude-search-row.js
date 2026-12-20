// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A search's row, a Grep's or a Glob's, as Claude Code's panel draws it in its new look: the pattern in weight 500 and
   the editor's monospaced font, the folder searched in weight 400 and the quiet ink, in a dark, a light and a high
   contrast theme, on the stand-in claude program (lib/claude-search-row.js). */
module.exports = {
  order: 2370,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-search-row').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
