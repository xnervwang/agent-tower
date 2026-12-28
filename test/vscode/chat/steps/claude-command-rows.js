// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The rows of a Claude Code page's command menu across the list and its scroll bar, as the panel's new look lays
   them out with only the slash typed and with words after it, in a dark, a light and a high contrast theme, on the
   stand-in claude program (lib/claude-command-rows.js). */
module.exports = {
  order: 2310,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-command-rows').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
