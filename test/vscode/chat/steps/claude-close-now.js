// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Report a problem on a Claude Code page closes as soon as it is sent, and how the report went comes in a
   notification, on the stand-in claude program (lib/claude-close-now.js). */
module.exports = {
  order: 4360,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-close-now').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
