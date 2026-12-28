// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rows of a Claude Code page's list of files and its scroll bar, as the panel's new look draws them with one file
   and with enough to scroll, in a dark, a light and two high contrast themes, on the stand-in claude program
   (lib/claude-file-rows.js). */
module.exports = {
  order: 2980,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-file-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
