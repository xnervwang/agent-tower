// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The model menu, the / and @ lists, the mode menu and a message's Fork or rewind menu under the pointer as Claude
   Code's panel draws them, in two high contrast themes and Dark Modern, on the stand-in claude program
   (lib/claude-menu-hover.js). */
module.exports = {
  order: 3090,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-menu-hover').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
