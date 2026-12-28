// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A shell call's box 6px under what is over it on a Claude Code page about 393 pixels wide, as the Claude Code
   panel's new look sets every call's box: under the name line of a Bash row, and under "Claude's request, before it
   was changed" of a row whose command the user changed, in Dark 2026, Light 2026 and both high contrast themes, on
   the stand-in claude program (lib/claude-shell-box-gap.js). */
module.exports = {
  order: 3690,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-shell-box-gap').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
