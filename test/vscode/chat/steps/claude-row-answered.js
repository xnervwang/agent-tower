// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code Edit's and Write's row once its own permission request is answered, before the call's result comes:
   open at once on its change, its count and the caret after it, the caret in the theme's quiet ink, kept as it was
   once the result comes; one the user shut while its card was folded stays shut; in a dark and a light theme, on
   the stand-in claude program, which holds each result back until the step lets it (lib/claude-row-answered.js). */
module.exports = {
  order: 3850,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-row-answered').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
