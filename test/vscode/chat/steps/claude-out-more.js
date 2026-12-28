// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A command output's foot on a Claude Code page, 3px under its lines and a row and a half high, its count under the
   pointer only taking the text colour, a copy of a listing taking the lines left out, and PowerShell output folded
   as a command's; in a dark, a light and a high contrast theme, on the stand-in claude program (lib/claude-out-more.js). */
module.exports = {
  order: 4780,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-out-more').run({ page, call, check, shot, until, folder: p.folder, root }),
};
