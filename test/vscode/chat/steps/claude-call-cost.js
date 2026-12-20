// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The cost on a Claude Code page's Edit and Write rows: the count the program gives once each call is allowed,
   on the line over the call, none on a Read's, the turn's on the reply's; the line wrapped
   between its figures 346 and 393 pixels wide, in a dark, a light and a high contrast theme, on the stand-in claude
   program (lib/claude-call-cost.js). */
module.exports = {
  order: 3340,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-call-cost').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
