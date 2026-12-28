// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Command outputs that the Claude Code panel draws specially: a git command's line-ending warnings folded into one
   line, and git status's advice left out of a folded output. On the stand-in claude program
   (lib/claude-call-outputs.js). */
module.exports = {
  order: 5360,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, sleep, p, root }) => require('../lib/claude-call-outputs').run({ page, call, check, shot, until, sleep, folder: p.folder, root }),
};
