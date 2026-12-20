// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The second answer of a Claude Code request whose rule is a long command: the rule's name cut to its first 28 and
   last 22 characters with " … " between them, the command in full its tooltip, its words kept whole, the card 314
   and 230 pixels wide in a dark and a light theme, on the stand-in claude program (lib/claude-rule-name-cut.js). */
module.exports = {
  order: 2740,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-rule-name-cut').run({ page, call, check, shot, until, folder: p.folder, root }),
};
