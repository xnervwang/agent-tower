// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A message of yours and a supervisor's notice sent while a turn runs, taken up into it: each once, where the program
   took it up, also with Focus view on and after a window reload, on the stand-in claude program
   (lib/claude-midturn-messages.js). */
module.exports = {
  order: 5800,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, w, p, root }) => require('../lib/claude-midturn-messages').run({ page, call, ext, check, shot, until, sleep, reload: w.reload, folder: p.folder, root }),
};
