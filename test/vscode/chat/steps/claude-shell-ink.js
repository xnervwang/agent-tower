// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A shell call's command on its row in the Claude Code panel's reading ink, worked out from the theme's text colour,
   the "$ " and what it printed keeping their own colours, in Dark 2026 with its own and a darker text colour, Light
   2026 and both high contrast themes, on the stand-in claude program (lib/claude-shell-ink.js). */
module.exports = {
  order: 3370,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-shell-ink').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
