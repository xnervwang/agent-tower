// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The messages nobody typed that fold to one line, a wake-up's, another conversation's, a notice it passed on and an
   event, drawn again from the transcript in a dark and a light theme, and the pin over a scheduled prompt's turn, on
   the stand-in claude program (lib/claude-wake-line.js). */
module.exports = {
  order: 5810,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-wake-line').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
