// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The number of the box for other words on a Claude Code plan request's card, one more than its answers shown, with
   and without a comment on the plan, and the key that goes into it, on the stand-in claude program
   (lib/claude-plan-deny-key.js). */
module.exports = {
  order: 6020,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, ext, check, shot, until, sleep, p, root }) => require('../lib/claude-plan-deny-key').run({ page, call, ext, check, shot, until, sleep, folder: p.folder, root }),
};
