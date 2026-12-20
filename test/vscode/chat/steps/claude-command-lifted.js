// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* On a Claude Code page, a Bash row above its permission request's card, which is folded to its title: the command
   kept to one row with Show more under it, and the Bash row's four rows once the request is declined. On the
   stand-in claude program (lib/claude-command-lifted.js). */
module.exports = {
  order: 6310,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, frameWith, p, root }) => require('../lib/claude-command-lifted').run({ page, call, check, shot, until, sleep, frameWith, folder: p.folder, root }),
};
