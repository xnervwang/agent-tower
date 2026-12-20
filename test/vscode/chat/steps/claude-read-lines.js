// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The lines a Claude Code Read reads on its row: the range after the file's name for a Read with an offset, and the
   lines at the row's right for one with a limit that got them all or one the program cut short, as the Claude Code
   panel's new look writes them, in a dark, a light and a high contrast theme, on the stand-in claude program
   (lib/claude-read-lines.js). */
module.exports = {
  order: 3280,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-read-lines').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
