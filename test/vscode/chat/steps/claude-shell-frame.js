// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A Claude Code shell call's box framed as the Claude Code panel's new look frames a Bash row's box, its rows, the
   foot of a folded output and its fill in a tab and in the side bar, and the box of what a command running in the
   foreground has printed, joined under its card, in a dark, a light and the high contrast themes, on the stand-in
   claude program, which holds each such command until the step lets it end (lib/claude-shell-frame.js). */
module.exports = {
  order: 4070,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-shell-frame').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
