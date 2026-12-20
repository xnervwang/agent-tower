// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Focus view with a long reply between two runs of calls: a line for each run, the reply whole and no line over your
   message, while the turn runs, once it has ended, with a background command's notice before the message and after
   a window reload, on the stand-in claude program (lib/claude-focus-text.js). */
module.exports = {
  order: 5790,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-focus-text').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
