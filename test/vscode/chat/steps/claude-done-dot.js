// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The dot of a Claude Code row that ended well, a command run without asking, one allowed from its card, the answered
   question and Focus view's lines, in Claude's green as the panel's new look draws it, in a dark, a light and both
   high contrast themes, on the stand-in claude program (lib/claude-done-dot.js). */
module.exports = {
  order: 3650,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-done-dot').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
