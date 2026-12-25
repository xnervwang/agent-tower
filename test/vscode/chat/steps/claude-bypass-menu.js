// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Bypass permissions on a Claude Code page: its red row in the mode menu asks VS Code's warning in a conversation that
   has not been in it, Cancel and Escape leaving the mode and Enter switching; once in it, the row and Shift+Tab take it
   with no warning; Shift+Tab passes over it elsewhere; a conversation opened again and a new one whose initial mode is
   it start in it; and a supervisor picks it as any conversation does (lib/claude-bypass-menu.js). */
module.exports = {
  order: 5775,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-bypass-menu').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
