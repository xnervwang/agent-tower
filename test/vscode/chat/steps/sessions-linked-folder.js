// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A new Claude Code conversation in a second window whose folder is reached through a symbolic link, a junction on
   Windows: its row is this project's, with no badge of another project (lib/sessions-linked-folder.js). */
module.exports = {
  order: 5635,
  needs: [],
  runs: ['fake'],
  run: ({ call, check, shot, until, sleep, w, root }) => require('../lib/sessions-linked-folder').run({ call, check, shot, until, sleep, openWindow: w.openWindow, root }),
};
