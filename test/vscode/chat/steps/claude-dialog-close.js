// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The close button in the head of Status, Slash commands, Context usage and Claude in Chrome: the one cross the
   panel's dialogs share, drawn in lines, in four themes, on the stand-in claude program (lib/claude-dialog-close.js). */
module.exports = {
  order: 2790,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-dialog-close').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
