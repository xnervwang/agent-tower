// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A click on a call row's head where the row's state is the button that folds it (Declined, Failed, a count, a
   write's lines, Command while a command waits): only the button opens and shuts the row, a click on the head's
   name, folder or empty room does nothing and the pointer there is the page's own, on a Claude Code page in a dark
   and a light theme and on an OpenCode page, on the stand-in claude program (lib/claude-head-click.js). */
module.exports = {
  order: 5200,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root, frameWith }) => require('../lib/claude-head-click').run({ page, call, check, shot, until, sleep, folder: p.folder, root, frameWith }),
};
