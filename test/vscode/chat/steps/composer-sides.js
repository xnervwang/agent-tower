// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The message box's sides and placeholder ink on a Claude Code and an OpenCode page, and its row of buttons at the
   widths of a side bar and of a tab on every agent's page, in a dark, a light and a high contrast theme, on the
   stand-ins (lib/composer-sides.js). */
module.exports = {
  order: 2640,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/composer-sides').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
