// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Bypass permissions on a Claude Code page, entered only from its red row in the mode menu after VS Code's warning:
   Cancel and Escape leave the mode, Enter switches, the mode button keeps its colours, Shift+Tab passes over it, a new
   conversation whose initial mode is it and one opened again start in Manual, and a supervisor picks it as any
   conversation does (lib/claude-bypass-menu.js). */
module.exports = {
  order: 5775,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-bypass-menu').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
