// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The row of a Write that made its file drawn as the whole file though its result gives the lines as a hunk, in a dark,
   a light and a high contrast theme, on the stand-in claude program (lib/claude-create-whole.js). */
module.exports = {
  order: 2190,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-create-whole').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
