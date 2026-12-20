// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The usage banner's words and states as Claude Code's panel gives them: a credit offer's label, a grace period,
   the line saying that a window whose limit was reached has been reset, the Fable limit's warning, which changes
   with the model picked, a warning closed in one conversation staying closed in another of the
   account, and the offer to ask the admin, on the stand-in claude program (lib/claude-limit-words.js). */
module.exports = {
  order: 4340,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-limit-words').run({ page, call, check, shot, until, folder: p.folder, root }),
};
