// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The answers of Claude Code's card for a chain of commands, as the Claude Code panel's new look draws them: for a
   chain of 23, for which the program suggests nothing to keep, Yes 1 and No 2 and the box for other words 3, with
   no answer that allows the call from now on, 3 going to the box and 2 saying No; for a chain of 5 the three
   answers again, in a dark and a light theme, on the stand-in claude program (lib/claude-chain-answers.js). */
module.exports = {
  order: 3580,
  needs: [],
  runs: ['fake'],
  run: ({ page, call, check, shot, until, p, root }) => require('../lib/claude-chain-answers').run({ page, call, check, shot, until, folder: p.folder, root }),
};
